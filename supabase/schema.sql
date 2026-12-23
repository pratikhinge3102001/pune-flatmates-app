-- =========================================================
-- Pune & PCMC Flatmates — Supabase Schema
-- Compatible with: Email + Password (JWT) & Google OAuth
-- Safe to run on both fresh and existing databases.
-- =========================================================

-- ENUMS
do $$ begin
  create type user_role as enum ('member', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type listing_status as enum ('pending_review', 'published', 'rejected', 'filled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type room_type as enum ('private', 'shared', 'master', 'full_flat');
exception when duplicate_object then null; end $$;

do $$ begin
  create type furnishing_type as enum ('unfurnished', 'semi_furnished', 'fully_furnished');
exception when duplicate_object then null; end $$;

do $$ begin
  create type gender_pref as enum ('any', 'male', 'female');
exception when duplicate_object then null; end $$;

do $$ begin
  create type contact_channel as enum ('phone', 'whatsapp', 'email');
exception when duplicate_object then null; end $$;

-- TABLES
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  avatar_url text,
  role user_role not null default 'member',
  verified boolean not null default false,
  is_banned boolean not null default false,
  created_at timestamptz not null default now()
);

-- Ensure avatar_url exists if migrating from the initial schema
alter table profiles add column if not exists avatar_url text;

create table if not exists channels (
  id serial primary key,
  city text not null check (city in ('pune', 'pcmc')),
  name text not null,
  slug text not null unique
);

create table if not exists listings (
  id bigserial primary key,
  owner_id uuid not null references profiles(id) on delete cascade,
  channel_slug text not null references channels(slug),
  title text not null check (char_length(title) >= 5),
  description text not null check (char_length(description) >= 10),
  room_type room_type not null default 'private',
  gender_pref gender_pref not null default 'any',
  furnishing furnishing_type not null default 'semi_furnished',
  rent integer not null check (rent >= 1000),
  deposit integer not null default 0 check (deposit >= 0),
  vacancies integer not null default 1 check (vacancies >= 1),
  is_broker boolean not null default false,
  hide_contact boolean not null default true,
  address_line1 text not null,
  address_line2 text,
  landmark text not null,
  pincode text not null check (pincode ~ '^[0-9]{6}$'),
  city text not null default 'Pune',
  state text not null default 'Maharashtra',
  country text not null default 'India',
  latitude double precision,
  longitude double precision,
  available_from date not null default current_date,
  phone text,
  whatsapp text,
  email text,
  status listing_status not null default 'pending_review',
  rejection_reason text,
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  telegram_message_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint at_least_one_contact check (
    coalesce(nullif(trim(phone), ''), nullif(trim(whatsapp), ''), nullif(trim(email), '')) is not null
  )
);

-- Ensure vacancies exists if migrating from an earlier schema
alter table listings add column if not exists vacancies integer not null default 1 check (vacancies >= 1);

-- PG / Hostel support columns
alter table listings add column if not exists area_name text;
alter table listings add column if not exists listing_category text not null default 'flat' check (listing_category in ('flat', 'pg'));
alter table listings add column if not exists pg_sharing text;
alter table listings add column if not exists pg_occupant text;
alter table listings add column if not exists pg_food_included boolean not null default false;
alter table listings add column if not exists pg_meals text[] not null default '{}';
alter table listings add column if not exists pg_services text[] not null default '{}';
alter table listings add column if not exists pg_rules text[] not null default '{}';
alter table listings add column if not exists pg_gate_closing text;
alter table listings add column if not exists pg_room_options jsonb not null default '[]'::jsonb;

create table if not exists seeker_profiles (
  user_id uuid primary key references profiles(id) on delete cascade,
  full_name text not null,
  preferred_areas text[] not null default '{}',
  max_budget integer not null check (max_budget >= 1000),
  room_type room_type not null default 'private',
  gender gender_pref not null default 'any',
  move_in_date date,
  about text not null check (char_length(about) >= 10),
  phone text,
  whatsapp text,
  email text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint seeker_at_least_one_contact check (
    coalesce(nullif(trim(phone), ''), nullif(trim(whatsapp), ''), nullif(trim(email), '')) is not null
  )
);

create table if not exists listing_photos (
  id bigserial primary key,
  listing_id bigint not null references listings(id) on delete cascade,
  storage_path text not null,
  public_url text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists saved_listings (
  user_id uuid not null references profiles(id) on delete cascade,
  listing_id bigint not null references listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

create table if not exists contact_clicks (
  id bigserial primary key,
  listing_id bigint not null references listings(id) on delete cascade,
  user_id uuid references profiles(id) on delete set null,
  channel contact_channel not null,
  created_at timestamptz not null default now()
);

create table if not exists contact_requests (
  id bigserial primary key,
  listing_id bigint not null references listings(id) on delete cascade,
  requester_id uuid not null references profiles(id) on delete cascade,
  intro_message text not null check (char_length(intro_message) >= 5),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  created_at timestamptz not null default now(),
  unique (listing_id, requester_id)
);

create table if not exists listing_reports (
  id bigserial primary key,
  listing_id bigint not null references listings(id) on delete cascade,
  reporter_id uuid not null references profiles(id) on delete cascade,
  reason text not null,
  note text,
  created_at timestamptz not null default now(),
  unique (listing_id, reporter_id)
);

-- INDEXES
create index if not exists idx_listings_status_channel on listings(status, channel_slug);
create index if not exists idx_listings_owner on listings(owner_id);
create index if not exists idx_contact_clicks_listing on contact_clicks(listing_id);

-- HELPER FUNCTIONS & TRIGGERS
create or replace function current_user_role()
returns user_role
language sql stable security definer
set search_path = public
as $$
  select role from profiles where id = auth.uid();
$$;

-- Syncs new Email/Password (JWT) and Google OAuth signups into public.profiles
create or replace function handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_email text;
  v_full_name text;
  v_avatar_url text;
begin
  v_email := coalesce(new.email, '');
  v_full_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(new.raw_user_meta_data->>'name'), ''),
    nullif(split_part(v_email, '@', 1), ''),
    'Member'
  );
  v_avatar_url := coalesce(
    nullif(trim(new.raw_user_meta_data->>'avatar_url'), ''),
    nullif(trim(new.raw_user_meta_data->>'picture'), '')
  );

  insert into public.profiles (id, full_name, email, avatar_url, role)
  values (
    new.id,
    v_full_name,
    v_email,
    v_avatar_url,
    'member'
  )
  on conflict (id) do update set
    full_name = case
      when nullif(trim(public.profiles.full_name), '') is null then excluded.full_name
      else public.profiles.full_name
    end,
    email = case
      when nullif(trim(excluded.email), '') is not null then excluded.email
      else public.profiles.email
    end,
    avatar_url = coalesce(public.profiles.avatar_url, excluded.avatar_url);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- Backfill profiles for any auth.users created before this trigger existed
insert into public.profiles (id, full_name, email, avatar_url, role)
select
  u.id,
  coalesce(
    nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(u.raw_user_meta_data->>'name'), ''),
    nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
    'Member'
  ),
  coalesce(u.email, ''),
  coalesce(
    nullif(trim(u.raw_user_meta_data->>'avatar_url'), ''),
    nullif(trim(u.raw_user_meta_data->>'picture'), '')
  ),
  'member'
from auth.users u
on conflict (id) do nothing;

create or replace function guard_listing_write()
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
    raise exception 'Account is banned from posting or editing listings.';
  end if;

  if v_role = 'admin' then
    new.updated_at := now();
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not coalesce(v_verified, false) then
      select count(*) into v_active_count
      from listings
      where owner_id = auth.uid()
        and status in ('pending_review', 'published');
      if v_active_count >= 2 then
        raise exception 'Unverified members can have at most 2 active or pending listings.';
      end if;
    end if;
    new.owner_id := auth.uid();
    new.status := 'pending_review';
    new.approved_by := null;
    new.approved_at := null;
    new.rejection_reason := null;
    new.updated_at := now();
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.status = 'filled' and old.owner_id = auth.uid() then
      new.approved_by := old.approved_by;
      new.approved_at := old.approved_at;
      new.updated_at := now();
      return new;
    end if;
    new.status := 'pending_review';
    new.approved_by := null;
    new.approved_at := null;
    new.rejection_reason := null;
    new.updated_at := now();
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_listing_write on listings;
create trigger trg_guard_listing_write
  before insert or update on listings
  for each row execute function guard_listing_write();

create or replace function auto_flag_reported_listing()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  select count(*) into v_count from listing_reports where listing_id = new.listing_id;
  if v_count >= 2 then
    update listings
      set status = 'pending_review', updated_at = now()
      where id = new.listing_id and status = 'published';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_auto_flag_reported on listing_reports;
create trigger trg_auto_flag_reported
  after insert on listing_reports
  for each row execute function auto_flag_reported_listing();

-- ROW LEVEL SECURITY (RLS)
alter table profiles enable row level security;
alter table channels enable row level security;
alter table listings enable row level security;
alter table listing_photos enable row level security;
alter table saved_listings enable row level security;
alter table contact_clicks enable row level security;
alter table contact_requests enable row level security;
alter table listing_reports enable row level security;
alter table seeker_profiles enable row level security;

drop policy if exists "Public read channels" on channels;
create policy "Public read channels" on channels for select using (true);

drop policy if exists "Authenticated read profiles" on profiles;
drop policy if exists "Public read profiles" on profiles;
create policy "Public read profiles" on profiles for select using (true);

drop policy if exists "Admin updates profiles" on profiles;
create policy "Admin updates profiles" on profiles
  for update to authenticated
  using (current_user_role() = 'admin')
  with check (current_user_role() = 'admin');

drop policy if exists "Anyone reads published listings" on listings;
create policy "Anyone reads published listings" on listings
  for select using (status = 'published' or owner_id = auth.uid() or current_user_role() = 'admin');

drop policy if exists "Members insert own pending listings" on listings;
create policy "Members insert own pending listings" on listings
  for insert to authenticated with check (auth.uid() = owner_id and status = 'pending_review');

drop policy if exists "Owner or admin updates listings" on listings;
create policy "Owner or admin updates listings" on listings
  for update to authenticated using (owner_id = auth.uid() or current_user_role() = 'admin');

drop policy if exists "Owner or admin deletes listings" on listings;
create policy "Owner or admin deletes listings" on listings
  for delete to authenticated using (owner_id = auth.uid() or current_user_role() = 'admin');

drop policy if exists "Read photos of visible listings" on listing_photos;
create policy "Read photos of visible listings" on listing_photos
  for select using (
    exists (select 1 from listings l where l.id = listing_id and (l.status = 'published' or l.owner_id = auth.uid() or current_user_role() = 'admin'))
  );

drop policy if exists "Owner or admin manages photos" on listing_photos;
create policy "Owner or admin manages photos" on listing_photos
  for all to authenticated
  using (
    exists (select 1 from listings l where l.id = listing_id and (l.owner_id = auth.uid() or current_user_role() = 'admin'))
  )
  with check (
    exists (select 1 from listings l where l.id = listing_id and (l.owner_id = auth.uid() or current_user_role() = 'admin'))
  );

drop policy if exists "Users manage own saved listings" on saved_listings;
create policy "Users manage own saved listings" on saved_listings
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Authenticated users log clicks" on contact_clicks;
create policy "Authenticated users log clicks" on contact_clicks
  for insert to authenticated with check (user_id is null or auth.uid() = user_id);

drop policy if exists "Owner or admin reads clicks" on contact_clicks;
create policy "Owner or admin reads clicks" on contact_clicks
  for select to authenticated using (
    current_user_role() = 'admin' or exists (select 1 from listings l where l.id = listing_id and l.owner_id = auth.uid())
  );

drop policy if exists "Users create own contact requests" on contact_requests;
create policy "Users create own contact requests" on contact_requests
  for insert to authenticated with check (auth.uid() = requester_id);

drop policy if exists "Requester owner or admin reads requests" on contact_requests;
create policy "Requester owner or admin reads requests" on contact_requests
  for select to authenticated using (
    auth.uid() = requester_id or current_user_role() = 'admin' or exists (select 1 from listings l where l.id = listing_id and l.owner_id = auth.uid())
  );

drop policy if exists "Owner or admin updates request status" on contact_requests;
create policy "Owner or admin updates request status" on contact_requests
  for update to authenticated using (
    current_user_role() = 'admin' or exists (select 1 from listings l where l.id = listing_id and l.owner_id = auth.uid())
  );

drop policy if exists "Users submit own reports" on listing_reports;
create policy "Users submit own reports" on listing_reports
  for insert to authenticated with check (auth.uid() = reporter_id);

drop policy if exists "Admin reads all reports" on listing_reports;
create policy "Admin reads all reports" on listing_reports
  for select to authenticated using (current_user_role() = 'admin' or auth.uid() = reporter_id);

drop policy if exists "Authenticated read active seekers" on seeker_profiles;
create policy "Authenticated read active seekers" on seeker_profiles
  for select to authenticated
  using (is_active = true or auth.uid() = user_id or current_user_role() = 'admin');

drop policy if exists "Users manage own seeker profile" on seeker_profiles;
create policy "Users manage own seeker profile" on seeker_profiles
  for all to authenticated
  using (auth.uid() = user_id or current_user_role() = 'admin')
  with check (auth.uid() = user_id or current_user_role() = 'admin');

drop policy if exists "Admin deletes contact requests" on contact_requests;
create policy "Admin deletes contact requests" on contact_requests
  for delete to authenticated using (current_user_role() = 'admin');

drop policy if exists "Admin deletes listing reports" on listing_reports;
create policy "Admin deletes listing reports" on listing_reports
  for delete to authenticated using (current_user_role() = 'admin');

-- STORAGE BUCKET & POLICIES (listing-photos)
insert into storage.buckets (id, name, public)
values ('listing-photos', 'listing-photos', true)
on conflict (id) do update set public = true;

drop policy if exists "Public read listing photos" on storage.objects;
create policy "Public read listing photos" on storage.objects
  for select using (bucket_id = 'listing-photos');

drop policy if exists "Authenticated upload listing photos" on storage.objects;
create policy "Authenticated upload listing photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'listing-photos');

drop policy if exists "Owner or admin deletes listing photos" on storage.objects;
create policy "Owner or admin deletes listing photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'listing-photos' and (owner = auth.uid() or current_user_role() = 'admin'));

-- SEED PUNE & PCMC CHANNELS
insert into channels (city, name, slug) values
  ('pune', 'Baner', 'baner'),
  ('pune', 'Balewadi', 'balewadi'),
  ('pune', 'Aundh', 'aundh'),
  ('pune', 'Kothrud', 'kothrud'),
  ('pune', 'Viman Nagar', 'viman-nagar'),
  ('pune', 'Kharadi', 'kharadi'),
  ('pune', 'Magarpatta City', 'magarpatta-city'),
  ('pcmc', 'Hinjewadi Ph 1', 'hinjewadi-ph-1'),
  ('pcmc', 'Hinjewadi Ph 2', 'hinjewadi-ph-2'),
  ('pcmc', 'Wakad', 'wakad'),
  ('pcmc', 'Pimple Saudagar', 'pimple-saudagar'),
  ('pcmc', 'Pimple Nilakh', 'pimple-nilakh'),
  ('pcmc', 'Ravet', 'ravet'),
  ('pcmc', 'Pimpri', 'pimpri'),
  ('pcmc', 'Chinchwad', 'chinchwad')
on conflict (slug) do nothing;

-- =========================================================
-- POST-SETUP (run separately after signing up once):
-- 1. Promote yourself to admin:
--    update profiles set role = 'admin', verified = true where email = 'YOUR_EMAIL';
-- 2. In Supabase Dashboard -> Authentication -> Providers:
--    - Enable Email (disable "Confirm email" for immediate JWT sign-in on signup)
--    - Enable Google OAuth (add http://localhost:3000/auth/callback to Redirect URLs)
-- 3. Create public Storage bucket named 'listing-photos'.
-- =========================================================
