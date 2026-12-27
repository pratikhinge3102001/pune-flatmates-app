-- =========================================================
-- IndiaSettle — Expand Database to All India
-- Preserves 100% of existing Pune & PCMC listings, services,
-- seekers, and chat records. Safe and idempotent.
-- =========================================================

-- 1. Allow any Indian city slug in channels (drop Pune/PCMC-only check)
alter table public.channels
  drop constraint if exists channels_city_check;

-- 2. Seed major All-India city channels so listings from any Indian city
--    satisfy the listings.channel_slug foreign key cleanly
insert into public.channels (city, name, slug) values
  ('bengaluru', 'Bengaluru', 'bengaluru'),
  ('mumbai', 'Mumbai', 'mumbai'),
  ('navi-mumbai', 'Navi Mumbai', 'navi-mumbai'),
  ('thane', 'Thane', 'thane'),
  ('hyderabad', 'Hyderabad', 'hyderabad'),
  ('delhi-ncr', 'Delhi NCR', 'delhi-ncr'),
  ('gurugram', 'Gurugram', 'gurugram'),
  ('noida', 'Noida', 'noida'),
  ('chennai', 'Chennai', 'chennai'),
  ('kolkata', 'Kolkata', 'kolkata'),
  ('ahmedabad', 'Ahmedabad', 'ahmedabad'),
  ('jaipur', 'Jaipur', 'jaipur'),
  ('indore', 'Indore', 'indore'),
  ('chandigarh', 'Chandigarh', 'chandigarh'),
  ('kochi', 'Kochi', 'kochi'),
  ('coimbatore', 'Coimbatore', 'coimbatore'),
  ('nagpur', 'Nagpur', 'nagpur'),
  ('surat', 'Surat', 'surat'),
  ('lucknow', 'Lucknow', 'lucknow'),
  ('india', 'Other Indian City', 'other-india')
on conflict (slug) do nothing;

-- 3. Add city column to seeker_profiles (defaults existing rows to Pune)
alter table public.seeker_profiles
  add column if not exists city text not null default 'Pune';

-- 4. Add fast city lookup indexes across listings & service_providers
create index if not exists idx_listings_status_city
  on public.listings (status, lower(city));

create index if not exists idx_service_providers_status_city
  on public.service_providers (status, lower(city));
