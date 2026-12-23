-- =========================================================
-- PuneSettle — AI Quotas, Pre-Moderation & OSM Provenance
-- Additive migration: safe to run on existing databases.
-- =========================================================

-- 1. AI USAGE LOGS (per-user daily free-tier caps)
create table if not exists ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  feature text not null check (feature in ('paste_to_post', 'smart_search', 'moderation')),
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_usage_logs_user_created
  on ai_usage_logs(user_id, created_at desc);

alter table ai_usage_logs enable row level security;

drop policy if exists "Users read own ai usage logs" on ai_usage_logs;
create policy "Users read own ai usage logs" on ai_usage_logs
  for select to authenticated
  using (auth.uid() = user_id or current_user_role() = 'admin');

drop policy if exists "Users insert own ai usage logs" on ai_usage_logs;
create policy "Users insert own ai usage logs" on ai_usage_logs
  for insert to authenticated
  with check (auth.uid() = user_id or current_user_role() = 'admin');

-- 2. AI MODERATION & IMPORT PROVENANCE COLUMNS ON LISTINGS
alter table listings add column if not exists ai_risk_level text check (ai_risk_level is null or ai_risk_level in ('low', 'medium', 'high'));
alter table listings add column if not exists ai_risk_reasons text[] not null default '{}';
alter table listings add column if not exists ai_checked_at timestamptz;
alter table listings add column if not exists source_type text not null default 'user' check (source_type in ('user', 'osm_public', 'admin_import'));
alter table listings add column if not exists source_ref text;
alter table listings add column if not exists is_unclaimed boolean not null default false;

-- 3. AI MODERATION & IMPORT PROVENANCE COLUMNS ON SERVICE PROVIDERS
alter table service_providers add column if not exists ai_risk_level text check (ai_risk_level is null or ai_risk_level in ('low', 'medium', 'high'));
alter table service_providers add column if not exists ai_risk_reasons text[] not null default '{}';
alter table service_providers add column if not exists ai_checked_at timestamptz;
alter table service_providers add column if not exists source_type text not null default 'user' check (source_type in ('user', 'osm_public', 'admin_import'));
alter table service_providers add column if not exists source_ref text;
alter table service_providers add column if not exists is_unclaimed boolean not null default false;

-- Allow OSM public shops to be imported without leaking a personal phone number
alter table service_providers drop constraint if exists service_at_least_one_contact;
alter table service_providers add constraint service_at_least_one_contact check (
  source_type = 'osm_public'
  or coalesce(nullif(trim(phone), ''), nullif(trim(whatsapp), '')) is not null
);

-- 4. UNIQUE PARTIAL INDEX TO PREVENT DUPLICATE OSM IMPORTS
create unique index if not exists idx_service_providers_source_ref_unique
  on service_providers(source_ref)
  where source_ref is not null;

-- 5. REFRESH PRIVACY-SAFE PUBLIC VIEW TO INCLUDE PROVENANCE FIELDS
drop view if exists service_providers_public;
create view service_providers_public as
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
  sp.ai_risk_level,
  sp.ai_risk_reasons,
  sp.ai_checked_at,
  sp.source_type,
  sp.source_ref,
  sp.is_unclaimed,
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

grant select on service_providers_public to anon, authenticated;
