-- =========================================================
-- PuneSettle — Allow server-side Service Role (MCP / CLI scripts)
-- to insert admin-owned drafts into listings & service_providers
-- =========================================================

create or replace function guard_service_provider_write()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_role user_role;
  v_verified boolean;
  v_banned boolean;
  v_active_count integer;
begin
  -- Allow trusted server-side Service Role calls when owner_id is an admin
  if auth.uid() is null and new.owner_id is not null and exists (
    select 1 from profiles where id = new.owner_id and role = 'admin'
  ) then
    new.updated_at := now();
    return new;
  end if;

  select role, verified, is_banned
    into v_role, v_verified, v_banned
    from profiles where id = auth.uid();

  if coalesce(v_banned, false) then
    raise exception 'Account is banned from posting or editing services.';
  end if;

  if v_role = 'admin' then
    new.updated_at := now();
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not coalesce(v_verified, false) then
      select count(*) into v_active_count
      from service_providers
      where owner_id = auth.uid()
        and status in ('pending_review', 'live');
      if v_active_count >= 2 then
        raise exception 'Unverified members can have at most 2 active or pending services.';
      end if;
    end if;
    new.owner_id := auth.uid();
    new.status := 'pending_review';
    new.is_verified := false;
    new.report_count := 0;
    new.updated_at := now();
    return new;
  end if;

  if tg_op = 'UPDATE' then
    new.owner_id := old.owner_id;
    new.is_verified := old.is_verified;
    new.report_count := old.report_count;
    new.status := 'pending_review';
    new.updated_at := now();
    return new;
  end if;

  return new;
end;
$$;

create or replace function guard_listing_write()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_role user_role;
  v_verified boolean;
  v_banned boolean;
  v_active_count integer;
begin
  -- Allow trusted server-side Service Role calls when owner_id is an admin
  if auth.uid() is null and new.owner_id is not null and exists (
    select 1 from profiles where id = new.owner_id and role = 'admin'
  ) then
    new.updated_at := now();
    return new;
  end if;

  select role, verified, is_banned
    into v_role, v_verified, v_banned
    from profiles where id = auth.uid();

  if coalesce(v_banned, false) then
    raise exception 'Account is banned from posting or editing listings.';
  end if;

  if v_role = 'admin' then
    new.updated_at := now();
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not coalesce(v_verified, false) then
      select count(*) into v_active_count
      from listings
      where owner_id = auth.uid()
        and status in ('pending_review', 'published');
      if v_active_count >= 2 then
        raise exception 'Unverified members can have at most 2 active or pending listings.';
      end if;
    end if;
    new.owner_id := auth.uid();
    new.status := 'pending_review';
    new.approved_by := null;
    new.approved_at := null;
    new.rejection_reason := null;
    new.updated_at := now();
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.status = 'filled' and old.owner_id = auth.uid() then
      new.approved_by := old.approved_by;
      new.approved_at := old.approved_at;
      new.updated_at := now();
      return new;
    end if;
    new.status := 'pending_review';
    new.approved_by := null;
    new.approved_at := null;
    new.rejection_reason := null;
    new.updated_at := now();
    return new;
  end if;

  return new;
end;
$$;
