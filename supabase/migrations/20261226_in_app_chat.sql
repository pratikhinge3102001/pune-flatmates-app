-- =========================================================
-- PuneSettle — Secure In-App Chat (Publisher <-> Subscriber)
-- Safe to run on existing databases.
-- =========================================================

create table if not exists chat_threads (
  id uuid primary key default gen_random_uuid(),
  listing_id bigint not null references listings(id) on delete cascade,
  publisher_id uuid not null references profiles(id) on delete cascade,
  subscriber_id uuid not null references profiles(id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'blocked', 'closed')),
  blocked_by uuid references profiles(id) on delete set null,
  last_message_preview text,
  last_message_at timestamptz not null default now(),
  publisher_last_read_at timestamptz not null default now(),
  subscriber_last_read_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(listing_id, subscriber_id),
  check (publisher_id <> subscriber_id)
);

create index if not exists idx_chat_threads_publisher on chat_threads(publisher_id, last_message_at desc);
create index if not exists idx_chat_threads_subscriber on chat_threads(subscriber_id, last_message_at desc);

create table if not exists chat_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references chat_threads(id) on delete cascade,
  sender_id uuid not null references profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) >= 1 and char_length(body) <= 1500),
  safety_warning text,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_thread_created on chat_messages(thread_id, created_at asc);

-- RLS for chat_threads
alter table chat_threads enable row level security;

drop policy if exists "Participants read own chat threads" on chat_threads;
create policy "Participants read own chat threads" on chat_threads
  for select to authenticated
  using (
    auth.uid() = publisher_id
    or auth.uid() = subscriber_id
    or current_user_role() = 'admin'
  );

drop policy if exists "Subscribers create chat threads" on chat_threads;
create policy "Subscribers create chat threads" on chat_threads
  for insert to authenticated
  with check (
    auth.uid() = subscriber_id
    and publisher_id <> subscriber_id
    and not exists (select 1 from profiles where id = auth.uid() and is_banned = true)
  );

drop policy if exists "Participants update own chat threads" on chat_threads;
create policy "Participants update own chat threads" on chat_threads
  for update to authenticated
  using (
    auth.uid() = publisher_id
    or auth.uid() = subscriber_id
    or current_user_role() = 'admin'
  );

-- RLS for chat_messages
alter table chat_messages enable row level security;

drop policy if exists "Participants read thread messages" on chat_messages;
create policy "Participants read thread messages" on chat_messages
  for select to authenticated
  using (
    exists (
      select 1 from chat_threads t
      where t.id = chat_messages.thread_id
        and (t.publisher_id = auth.uid() or t.subscriber_id = auth.uid() or current_user_role() = 'admin')
    )
  );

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
    )
  );

-- Enable Supabase Realtime for instant in-app messaging
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'chat_messages'
  ) then
    alter publication supabase_realtime add table chat_messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'chat_threads'
  ) then
    alter publication supabase_realtime add table chat_threads;
  end if;
end $$;
