-- =========================================================
-- PuneSettle — Add email column to service_providers
-- Safe to run on existing databases.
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
    then sp.email
    else null
  end as email,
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
