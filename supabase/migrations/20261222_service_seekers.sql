-- =========================================================
-- PuneSettle — Service Seekers (Reverse Directory)
-- Lets residents post service requirements (including custom
-- services not yet listed on the app) so service providers
-- can contact them directly.
-- =========================================================

create table if not exists service_seekers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) >= 2),
  service_category text not null,
  custom_service_name text,
  area text not null check (char_length(trim(area)) >= 2),
  budget integer check (budget is null or budget >= 0),
  pricing_unit text not null default 'per_visit' check (pricing_unit in ('per_visit', 'per_hour', 'monthly', 'varies')),
  needed_by date,
  details text not null check (char_length(trim(details)) >= 10),
  phone text,
  whatsapp text,
  email text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint service_seeker_at_least_one_contact check (
    coalesce(nullif(trim(phone), ''), nullif(trim(whatsapp), ''), nullif(trim(email), '')) is not null
  ),
  constraint service_seeker_custom_name_required check (
    service_category <> 'custom' or nullif(trim(coalesce(custom_service_name, '')), '') is not null
  )
);

create index if not exists idx_service_seekers_active_cat on service_seekers(is_active, service_category);
create index if not exists idx_service_seekers_user on service_seekers(user_id);

alter table service_seekers enable row level security;

drop policy if exists "Authenticated read active service seekers" on service_seekers;
create policy "Authenticated read active service seekers" on service_seekers
  for select to authenticated
  using (is_active = true or auth.uid() = user_id or current_user_role() = 'admin');

drop policy if exists "Users manage own service seekers" on service_seekers;
create policy "Users manage own service seekers" on service_seekers
  for all to authenticated
  using (auth.uid() = user_id or current_user_role() = 'admin')
  with check (auth.uid() = user_id or current_user_role() = 'admin');
