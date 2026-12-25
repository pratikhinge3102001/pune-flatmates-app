-- =========================================================
-- PuneSettle — Pune & PCMC Jobs Portal
-- Safe to run on existing databases (does not alter existing tables).
-- =========================================================

create table if not exists jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id) on delete cascade,
  title text not null check (char_length(title) >= 4),
  company text not null check (char_length(company) >= 2),
  category text not null default 'it_software',
  area_name text not null default 'Pune',
  work_mode text not null default 'onsite' check (work_mode in ('onsite', 'hybrid', 'remote')),
  job_type text not null default 'full_time' check (job_type in ('full_time', 'internship', 'part_time', 'contract')),
  experience_level text not null default 'any' check (experience_level in ('fresher', '1_3_yrs', '3_5_yrs', '5_plus_yrs', 'any')),
  salary_min integer,
  salary_max integer,
  salary_text text,
  skills text[] not null default '{}',
  description text not null check (char_length(description) >= 15),
  apply_url text,
  contact_email text,
  contact_phone text,
  status text not null default 'pending_review' check (status in ('pending_review', 'live', 'closed')),
  is_verified boolean not null default false,
  source_type text not null default 'user' check (source_type in ('user', 'adzuna', 'remotive', 'telegram', 'admin_import')),
  source_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_jobs_status_created on jobs(status, created_at desc);
create index if not exists idx_jobs_category on jobs(category);
create unique index if not exists idx_jobs_source_ref_unique
  on jobs(source_ref)
  where source_ref is not null;

-- Guard trigger: members always insert as pending_review; admins & trusted Service Role can manage
create or replace function guard_job_write()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_role user_role;
  v_banned boolean;
begin
  if auth.uid() is null and new.owner_id is not null and exists (
    select 1 from profiles where id = new.owner_id and role = 'admin'
  ) then
    new.updated_at := now();
    return new;
  end if;

  select role, is_banned into v_role, v_banned from profiles where id = auth.uid();

  if coalesce(v_banned, false) then
    raise exception 'Account is banned from posting or editing jobs.';
  end if;

  if v_role = 'admin' then
    new.updated_at := now();
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.owner_id := auth.uid();
    new.status := 'pending_review';
    new.is_verified := false;
    new.updated_at := now();
    return new;
  end if;

  if tg_op = 'UPDATE' then
    new.owner_id := old.owner_id;
    new.is_verified := old.is_verified;
    if new.status <> 'closed' then
      new.status := 'pending_review';
    end if;
    new.updated_at := now();
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_job_write on jobs;
create trigger trg_guard_job_write
  before insert or update on jobs
  for each row execute function guard_job_write();

-- RLS Policies
alter table jobs enable row level security;

drop policy if exists "Anyone reads live jobs" on jobs;
create policy "Anyone reads live jobs" on jobs
  for select using (status = 'live' or owner_id = auth.uid() or current_user_role() = 'admin');

drop policy if exists "Members insert own pending jobs" on jobs;
create policy "Members insert own pending jobs" on jobs
  for insert to authenticated
  with check (auth.uid() = owner_id and status = 'pending_review');

drop policy if exists "Owner or admin updates jobs" on jobs;
create policy "Owner or admin updates jobs" on jobs
  for update to authenticated
  using (owner_id = auth.uid() or current_user_role() = 'admin');

drop policy if exists "Owner or admin deletes jobs" on jobs;
create policy "Owner or admin deletes jobs" on jobs
  for delete to authenticated
  using (owner_id = auth.uid() or current_user_role() = 'admin');
