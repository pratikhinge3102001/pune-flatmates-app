-- =========================================================
-- PuneSettle — Publisher-Only Flat Photos & Videos in Chat
-- Safe to run on existing databases.
-- =========================================================

alter table chat_messages
  add column if not exists media_url text,
  add column if not exists media_type text;

alter table chat_messages
  drop constraint if exists chat_messages_media_type_check;
alter table chat_messages
  add constraint chat_messages_media_type_check
  check (media_type is null or media_type in ('image', 'video'));

-- Allow media-only messages (caption optional when media_url is present)
alter table chat_messages
  drop constraint if exists chat_messages_body_check;
alter table chat_messages
  add constraint chat_messages_body_check
  check (
    (char_length(trim(body)) >= 1 and char_length(body) <= 1500)
    or (media_url is not null and char_length(body) <= 1500)
  );

-- Enforce publisher-only media sending at the PostgreSQL RLS layer
drop policy if exists "Participants send messages in open threads" on chat_messages;
create policy "Participants send messages in open threads" on chat_messages
  for insert to authenticated
  with check (
    auth.uid() = sender_id
    and not exists (select 1 from profiles where id = auth.uid() and is_banned = true)
    and exists (
      select 1 from chat_threads t
      where t.id = chat_messages.thread_id
        and t.status = 'open'
        and (t.publisher_id = auth.uid() or t.subscriber_id = auth.uid())
        and (
          (chat_messages.media_url is null and chat_messages.media_type is null)
          or t.publisher_id = auth.uid()
        )
    )
  );

-- Create Storage bucket for chat flat photos & videos (max 20 MB)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-media',
  'chat-media',
  true,
  20971520,
  array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Storage RLS: anyone can view uploaded flat photos/videos via URL; only the thread's publisher can upload
drop policy if exists "Public read chat media" on storage.objects;
create policy "Public read chat media" on storage.objects
  for select
  using (bucket_id = 'chat-media');

drop policy if exists "Publishers upload chat media" on storage.objects;
create policy "Publishers upload chat media" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'chat-media'
    and (storage.foldername(name))[1] is not null
    and exists (
      select 1 from chat_threads t
      where t.id::text = (storage.foldername(name))[1]
        and t.publisher_id = auth.uid()
        and t.status = 'open'
    )
  );
