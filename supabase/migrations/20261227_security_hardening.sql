-- =========================================================
-- PuneSettle — Security Hardening Migration (F1, F3, F5)
-- Safe and idempotent on existing databases.
-- =========================================================

-- 1. Prevent anonymous email / role / ban-status scraping on profiles
--    while keeping public listing/chat joins (id, full_name, avatar_url, verified) working.
revoke select on table public.profiles from anon;
grant select (id, full_name, avatar_url, verified, created_at) on table public.profiles to anon;

-- 2. Harden listing-photos Storage bucket (max 5 MB, images only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'listing-photos',
  'listing-photos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Block banned users from uploading to listing-photos
drop policy if exists "Authenticated upload listing photos" on storage.objects;
create policy "Authenticated upload listing photos" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'listing-photos'
    and not exists (select 1 from public.profiles where id = auth.uid() and is_banned = true)
  );

-- 3. Enforce http(s) protocol on jobs.apply_url at the DB layer (prevents javascript: XSS)
update public.jobs
  set apply_url = null
  where apply_url is not null
    and apply_url !~* '^https?://';

alter table public.jobs
  drop constraint if exists jobs_apply_url_http_check;
alter table public.jobs
  add constraint jobs_apply_url_http_check
  check (apply_url is null or apply_url ~* '^https?://');
