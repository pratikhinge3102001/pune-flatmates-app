-- =========================================================
-- Pune & PCMC Flatmates — Hyperlocal Day-to-Day Services
-- Additive migration: does NOT modify existing tables/data.
-- Safe to run in Supabase SQL Editor.
-- =========================================================

-- 1. SERVICE PROVIDERS
create table if not exists service_providers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id) on delete cascade,
  category text not null,
  business_name text not null check (char_length(trim(business_name)) >= 3),
  description text not null check (char_length(trim(description)) >= 10),
  service_mode text not null default 'home_visit' check (service_mode in ('home_visit', 'shop', 'both')),
  areas_served text[] not null default '{}',
  starting_price integer check (starting_price is null or starting_price >= 0),
  pricing_unit text not null default 'per_visit' check (pricing_unit in ('per_visit', 'per_hour', 'monthly', 'varies')),
  timings text,
  experience_years integer check (experience_years is null or experience_years >= 0),
  languages text[] not null default '{}',
  gender_tag text not null default 'any' check (gender_tag in ('any', 'female', 'male')),
  address_line1 text,
  landmark text,
  pincode text check (pincode is null or pincode = '' or pincode ~ '^[0-9]{6}$'),
  city text not null default 'Pune',
  state text not null default 'Maharashtra',
  lat double precision,
  lng double precision,
  phone text,
  whatsapp text,
  hide_contact boolean not null default true,
  status text not null default 'pending_review' check (status in ('pending_review', 'live', 'hidden')),
  is_verified boolean not null default false,
  report_count integer not null default 0,
  telegram_message_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint service_at_least_one_contact check (
    coalesce(nullif(trim(phone), ''), nullif(trim(whatsapp), '')) is not null
  ),
  constraint service_shop_requires_address check (
    service_mode = 'home_visit' or nullif(trim(coalesce(address_line1, '')), '') is not null
  )
);

-- 2. SERVICE CONTACT REQUESTS
create table if not exists service_contact_requests (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references service_providers(id) on delete cascade,
  requester_id uuid not null references profiles(id) on delete cascade,
  message text not null check (char_length(trim(message)) >= 5),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  created_at timestamptz not null default now(),
  unique (service_id, requester_id)
);

-- 3. SERVICE REVIEWS
create table if not exists service_reviews (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references service_providers(id) on delete cascade,
  reviewer_id uuid not null references profiles(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  unique (service_id, reviewer_id)
);

-- 4. SERVICE REPORTS
create table if not exists service_reports (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references service_providers(id) on delete cascade,
  reporter_id uuid not null references profiles(id) on delete cascade,
  reason text not null check (char_length(trim(reason)) >= 3),
  created_at timestamptz not null default now(),
  unique (service_id, reporter_id)
);

-- INDEXES
create index if not exists idx_service_providers_status_cat on service_providers(status, category);
create index if not exists idx_service_providers_owner on service_providers(owner_id);
create index if not exists idx_service_providers_areas on service_providers using gin (areas_served);
create index if not exists idx_service_contact_requests_service on service_contact_requests(service_id);
create index if not exists idx_service_reviews_service on service_reviews(service_id);
create index if not exists idx_service_reports_service on service_reports(service_id);

-- GUARDRAIL TRIGGERS
create or replace function guard_service_provider_write()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_role user_role;
  v_verified boolean;
  v_banned boolean;
  v_active_count integer;
begin
  select role, verified, is_banned
    into v_role, v_verified, v_banned
    from profiles where id = auth.uid();

  if coalesce(v_banned, false) then
    raise exception 'Account is banned from posting or editing services.';
  end if;

  if v_role = 'admin' then
    new.updated_at := now();
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not coalesce(v_verified, false) then
      select count(*) into v_active_count
      from service_providers
      where owner_id = auth.uid()
        and status in ('pending_review', 'live');
      if v_active_count >= 2 then
        raise exception 'Unverified members can have at most 2 active or pending services.';
      end if;
    end if;

    new.owner_id := auth.uid();
    new.status := 'pending_review';
    new.is_verified := false;
    new.report_count := 0;
    new.telegram_message_id := null;
    new.updated_at := now();
    return new;
  end if;

  if tg_op = 'UPDATE' then
    new.owner_id := old.owner_id;
    new.is_verified := old.is_verified;
    new.report_count := old.report_count;
    new.telegram_message_id := old.telegram_message_id;

    if new.status = 'hidden' and old.owner_id = auth.uid() then
      new.updated_at := now();
      return new;
    end if;

    -- Editing a live or hidden service resets it to pending_review
    new.status := 'pending_review';
    new.updated_at := now();
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_service_provider_write on service_providers;
create trigger trg_guard_service_provider_write
  before insert or update on service_providers
  for each row execute function guard_service_provider_write();

create or replace function auto_flag_reported_service()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  select count(*) into v_count from service_reports where service_id = new.service_id;
  update service_providers
    set report_count = v_count,
        status = case when v_count >= 2 and status = 'live' then 'pending_review' else status end,
        updated_at = now()
    where id = new.service_id;
  return new;
end;
$$;

drop trigger if exists trg_auto_flag_reported_service on service_reports;
create trigger trg_auto_flag_reported_service
  after insert on service_reports
  for each row execute function auto_flag_reported_service();

create or replace function guard_service_review_write()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_owner_id uuid;
  v_status text;
begin
  select owner_id, status into v_owner_id, v_status
  from service_providers where id = new.service_id;

  if v_owner_id is null then
    raise exception 'Service provider not found.';
  end if;

  if v_status <> 'live' then
    raise exception 'Reviews can only be submitted for live services.';
  end if;

  if v_owner_id = auth.uid() then
    raise exception 'You cannot review your own service.';
  end if;

  new.reviewer_id := auth.uid();
  return new;
end;
$$;

drop trigger if exists trg_guard_service_review_write on service_reviews;
create trigger trg_guard_service_review_write
  before insert or update on service_reviews
  for each row execute function guard_service_review_write();

-- PRIVACY-SAFE PUBLIC VIEW (masks phone, whatsapp & exact address_line1 when hide_contact = true)
create or replace view service_providers_public as
select
  sp.id,
  sp.owner_id,
  sp.category,
  sp.business_name,
  sp.description,
  sp.service_mode,
  sp.areas_served,
  sp.starting_price,
  sp.pricing_unit,
  sp.timings,
  sp.experience_years,
  sp.languages,
  sp.gender_tag,
  case
    when not sp.hide_contact
      or sp.owner_id = auth.uid()
      or current_user_role() = 'admin'
      or exists (
        select 1 from service_contact_requests scr
        where scr.service_id = sp.id
          and scr.requester_id = auth.uid()
          and scr.status = 'approved'
      )
    then sp.address_line1
    else null
  end as address_line1,
  sp.landmark,
  sp.pincode,
  sp.city,
  sp.state,
  sp.lat,
  sp.lng,
  case
    when not sp.hide_contact
      or sp.owner_id = auth.uid()
      or current_user_role() = 'admin'
      or exists (
        select 1 from service_contact_requests scr
        where scr.service_id = sp.id
          and scr.requester_id = auth.uid()
          and scr.status = 'approved'
      )
    then sp.phone
    else null
  end as phone,
  case
    when not sp.hide_contact
      or sp.owner_id = auth.uid()
      or current_user_role() = 'admin'
      or exists (
        select 1 from service_contact_requests scr
        where scr.service_id = sp.id
          and scr.requester_id = auth.uid()
          and scr.status = 'approved'
      )
    then sp.whatsapp
    else null
  end as whatsapp,
  sp.hide_contact,
  sp.status,
  sp.is_verified,
  sp.report_count,
  sp.telegram_message_id,
  sp.created_at,
  sp.updated_at,
  coalesce(rev.avg_rating, 0)::numeric(3,2) as avg_rating,
  coalesce(rev.review_count, 0)::integer as review_count
from service_providers sp
left join (
  select
    service_id,
    avg(rating)::numeric(3,2) as avg_rating,
    count(*)::integer as review_count
  from service_reviews
  group by service_id
) rev on rev.service_id = sp.id
where sp.status = 'live'
   or sp.owner_id = auth.uid()
   or current_user_role() = 'admin';

-- ROW LEVEL SECURITY (RLS)
alter table service_providers enable row level security;
alter table service_contact_requests enable row level security;
alter table service_reviews enable row level security;
alter table service_reports enable row level security;

-- service_providers policies
drop policy if exists "Public read live services" on service_providers;
create policy "Public read live services" on service_providers
  for select using (
    status = 'live'
    or owner_id = auth.uid()
    or current_user_role() = 'admin'
  );

drop policy if exists "Authenticated insert own pending services" on service_providers;
create policy "Authenticated insert own pending services" on service_providers
  for insert to authenticated
  with check (auth.uid() = owner_id and status = 'pending_review');

drop policy if exists "Owner or admin updates services" on service_providers;
create policy "Owner or admin updates services" on service_providers
  for update to authenticated
  using (owner_id = auth.uid() or current_user_role() = 'admin');

drop policy if exists "Owner or admin deletes services" on service_providers;
create policy "Owner or admin deletes services" on service_providers
  for delete to authenticated
  using (owner_id = auth.uid() or current_user_role() = 'admin');

-- service_contact_requests policies
drop policy if exists "Users create own service contact requests" on service_contact_requests;
create policy "Users create own service contact requests" on service_contact_requests
  for insert to authenticated
  with check (auth.uid() = requester_id);

drop policy if exists "Requester owner or admin reads service requests" on service_contact_requests;
create policy "Requester owner or admin reads service requests" on service_contact_requests
  for select to authenticated
  using (
    auth.uid() = requester_id
    or current_user_role() = 'admin'
    or exists (
      select 1 from service_providers sp
      where sp.id = service_id and sp.owner_id = auth.uid()
    )
  );

drop policy if exists "Owner or admin updates service requests" on service_contact_requests;
create policy "Owner or admin updates service requests" on service_contact_requests
  for update to authenticated
  using (
    current_user_role() = 'admin'
    or exists (
      select 1 from service_providers sp
      where sp.id = service_id and sp.owner_id = auth.uid()
    )
  );

-- service_reviews policies
drop policy if exists "Anyone reads service reviews" on service_reviews;
create policy "Anyone reads service reviews" on service_reviews
  for select using (
    exists (
      select 1 from service_providers sp
      where sp.id = service_id
        and (sp.status = 'live' or sp.owner_id = auth.uid() or current_user_role() = 'admin')
    )
  );

drop policy if exists "Authenticated users insert own service review" on service_reviews;
create policy "Authenticated users insert own service review" on service_reviews
  for insert to authenticated
  with check (auth.uid() = reviewer_id);

drop policy if exists "Authenticated users update own service review" on service_reviews;
create policy "Authenticated users update own service review" on service_reviews
  for update to authenticated
  using (auth.uid() = reviewer_id)
  with check (auth.uid() = reviewer_id);

drop policy if exists "Reviewer or admin deletes service review" on service_reviews;
create policy "Reviewer or admin deletes service review" on service_reviews
  for delete to authenticated
  using (auth.uid() = reviewer_id or current_user_role() = 'admin');

-- service_reports policies
drop policy if exists "Authenticated users submit service reports" on service_reports;
create policy "Authenticated users submit service reports" on service_reports
  for insert to authenticated
  with check (auth.uid() = reporter_id);

drop policy if exists "Admin or reporter reads service reports" on service_reports;
create policy "Admin or reporter reads service reports" on service_reports
  for select to authenticated
  using (current_user_role() = 'admin' or auth.uid() = reporter_id);

drop policy if exists "Admin deletes service requests" on service_contact_requests;
create policy "Admin deletes service requests" on service_contact_requests
  for delete to authenticated using (current_user_role() = 'admin');

drop policy if exists "Admin deletes service reports" on service_reports;
create policy "Admin deletes service reports" on service_reports
  for delete to authenticated using (current_user_role() = 'admin');

-- Grant read access on public view
grant select on service_providers_public to anon, authenticated;
