-- =========================================================
-- PuneSettle — Open full address, phone, WhatsApp & email
-- publicly on live Services (no login required).
-- Flat/Room listings remain protected by contact requests.
-- =========================================================

alter table service_providers add column if not exists email text;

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
  sp.address_line1,
  sp.landmark,
  sp.pincode,
  sp.city,
  sp.state,
  sp.lat,
  sp.lng,
  sp.phone,
  sp.whatsapp,
  sp.email,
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

-- Ensure published PG listings are publicly readable with open contacts (no login required)
drop policy if exists "Anyone reads published listings" on listings;
create policy "Anyone reads published listings" on listings
  for select using (status = 'published' or owner_id = auth.uid() or current_user_role() = 'admin');

update listings
set hide_contact = false
where listing_category = 'pg';
