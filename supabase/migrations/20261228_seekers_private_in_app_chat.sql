-- =========================================================
-- IndiaSettle — Privacy-First Seekers + Direct Seeker Chat
-- Removes phone/email requirement for Room & Service Seekers
-- and enables direct Secure In-App Chat with seekers.
-- =========================================================

-- 1. Drop contact requirement constraints on seeker tables
alter table public.seeker_profiles
  drop constraint if exists seeker_at_least_one_contact;

alter table public.service_seekers
  drop constraint if exists service_seeker_at_least_one_contact;

-- 2. Extend chat_threads to support direct Room Seeker & Service Seeker threads
alter table public.chat_threads
  alter column listing_id drop not null;

alter table public.chat_threads
  add column if not exists context_type text not null default 'listing';

alter table public.chat_threads
  drop constraint if exists chat_threads_context_type_check;
alter table public.chat_threads
  add constraint chat_threads_context_type_check
  check (context_type in ('listing', 'room_seeker', 'service_seeker'));

alter table public.chat_threads
  add column if not exists context_title text;

create unique index if not exists idx_chat_threads_direct_unique
  on public.chat_threads(publisher_id, subscriber_id, context_type)
  where listing_id is null;

-- Allow flat/PG owners & service providers (publisher_id) to initiate direct seeker chats
drop policy if exists "Subscribers create chat threads" on public.chat_threads;
create policy "Participants create chat threads" on public.chat_threads
  for insert to authenticated
  with check (
    (auth.uid() = subscriber_id or (auth.uid() = publisher_id and listing_id is null))
    and publisher_id <> subscriber_id
    and not exists (select 1 from public.profiles where id = auth.uid() and is_banned = true)
  );
