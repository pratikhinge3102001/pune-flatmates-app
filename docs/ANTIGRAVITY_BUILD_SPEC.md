# Pune & PCMC Flatmates — Final Build Spec for Google Antigravity

> **How to use this file:** Place this file and `pune-flatmates-prototype.html` in the root of an empty project folder, open it in **Google Antigravity**, and run the 4 phased prompts at the bottom one at a time.

---

## 1. Product Overview & Locked Stack

A moderated **Pune & PCMC flatmates and room-finding** web app (mobile-first PWA) that uses a **single unified channel** for all Pune & PCMC regions (with locality/area filtering and searchable `#locality` hashtags) plus an automatic **Telegram Bot broadcast** whenever an Admin approves a listing.

| Layer | Choice (Free Tier) |
|---|---|
| Frontend + API Routes | Next.js (App Router, TypeScript, Tailwind CSS) |
| Database + Auth + Storage | Supabase Free Tier (PostgreSQL + RLS + **Free Email 6-Digit OTP** / Google OAuth + Storage) |
| Hosting | Vercel Hobby (Free Tier) |
| Broadcast Integration | Telegram Bot API (Free, `@BotFather` + public channel) |
| Maps & Geocoding | **OpenStreetMap + Leaflet.js** (free, no API key) + **Nominatim** geocoding (cached in DB) + free Google Maps link |
| Mobile App Path | Progressive Web App (PWA) first; Capacitor Android wrapper later |

**Design reference:** Match the layout, colors (`#0f172a` sidebar, `#0f766e` primary teal, `#229ed9` Telegram blue), filters, cards, modals, and workflows in `pune-flatmates-prototype.html`.

---

## 2. Unified 2-Account Role Model

- **`member` (Unified Subscriber + Publisher):** Default role for every signup. Any non-banned member can freely switch between **Browse Rooms** (view approved listings, filter, save, contact via Phone/WhatsApp/Email) and **Post a Room** (submit/edit own listings, mark filled, track contact clicks).
- **`admin`:** Separate privileged role. Reviews the `pending_review` queue, approves listings (triggers Telegram auto-post), rejects with feedback, unpublishes, toggles `verified` badge, and toggles `is_banned`.

### Moderation & Anti-Spam Guardrails (Mandatory)
1. **No self-approval:** Every new listing is forced to `status = 'pending_review'`.
2. **Edit reset:** Editing any `published` or `rejected` listing resets `status = 'pending_review'` and clears `approved_by` / `approved_at`.
3. **Unverified post limit:** Unverified members (`verified = false`) can have at most **2** active listings (`status IN ('pending_review', 'published')`). Verified members have no cap.
4. **Ban switch:** If `profiles.is_banned = true`, the member cannot insert or update listings (enforced by RLS + trigger).
5. **Admin-only broadcast:** Telegram Bot API calls run **strictly server-side** inside Next.js API routes after verifying `role === 'admin'`.
6. **Trust & anti-scam safety:** Every listing detail view and Telegram post includes the scam warning (*"Never pay token money or gate-pass fees before visiting in person."*), and **2+ community reports** automatically reset a `published` listing back to `pending_review` for Admin review.
7. **Privacy-first contact protection (ALL genders — Male, Female & Any):** `hide_contact` defaults to `true`. Phone, WhatsApp, email, and exact `address_line1` are **never** posted to the public Telegram channel and are hidden inside the app until the poster approves a seeker's `contact_requests` row (max 5 requests/day/user). Contact details auto-hide when `status = 'filled'`.

---

## 3. Complete Supabase SQL Schema (Run in SQL Editor)

```sql
-- =========================================================
-- ENUMS
-- =========================================================
create type user_role as enum ('member', 'admin');
create type listing_status as enum ('pending_review', 'published', 'rejected', 'filled');
create type room_type as enum ('private', 'shared', 'master', 'full_flat');
create type furnishing_type as enum ('unfurnished', 'semi_furnished', 'fully_furnished');
create type gender_pref as enum ('any', 'male', 'female');
create type contact_channel as enum ('phone', 'whatsapp', 'email');

-- =========================================================
-- TABLES
-- =========================================================
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  role user_role not null default 'member',
  verified boolean not null default false,
  is_banned boolean not null default false,
  created_at timestamptz not null default now()
);

create table channels (
  id serial primary key,
  city text not null check (city in ('pune', 'pcmc')),
  name text not null,
  slug text not null unique
);

create table listings (
  id bigserial primary key,
  owner_id uuid not null references profiles(id) on delete cascade,
  channel_slug text not null references channels(slug),
  title text not null check (char_length(title) >= 5),
  description text not null check (char_length(description) >= 10),
  room_type room_type not null default 'private',
  gender_pref gender_pref not null default 'any',
  furnishing furnishing_type not null default 'semi_furnished',
  rent integer not null check (rent >= 1000),
  deposit integer not null default 0 check (deposit >= 0),
  is_broker boolean not null default false,
  hide_contact boolean not null default true,
  address_line1 text not null,
  address_line2 text,
  landmark text not null,
  pincode text not null check (pincode ~ '^[0-9]{6}$'),
  city text not null default 'Pune',
  state text not null default 'Maharashtra',
  country text not null default 'India',
  latitude double precision,
  longitude double precision,
  available_from date not null default current_date,
  phone text,
  whatsapp text,
  email text,
  status listing_status not null default 'pending_review',
  rejection_reason text,
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  telegram_message_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint at_least_one_contact check (
    coalesce(nullif(trim(phone), ''), nullif(trim(whatsapp), ''), nullif(trim(email), '')) is not null
  )
);

create table listing_photos (
  id bigserial primary key,
  listing_id bigint not null references listings(id) on delete cascade,
  storage_path text not null,
  public_url text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table saved_listings (
  user_id uuid not null references profiles(id) on delete cascade,
  listing_id bigint not null references listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

create table contact_clicks (
  id bigserial primary key,
  listing_id bigint not null references listings(id) on delete cascade,
  user_id uuid references profiles(id) on delete set null,
  channel contact_channel not null,
  created_at timestamptz not null default now()
);

create table contact_requests (
  id bigserial primary key,
  listing_id bigint not null references listings(id) on delete cascade,
  requester_id uuid not null references profiles(id) on delete cascade,
  intro_message text not null check (char_length(intro_message) >= 5),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  created_at timestamptz not null default now(),
  unique (listing_id, requester_id)
);

create table listing_reports (
  id bigserial primary key,
  listing_id bigint not null references listings(id) on delete cascade,
  reporter_id uuid not null references profiles(id) on delete cascade,
  reason text not null,
  note text,
  created_at timestamptz not null default now(),
  unique (listing_id, reporter_id)
);

-- Auto-hide listing back to pending_review once it receives 2+ reports
create or replace function auto_flag_reported_listing()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  select count(*) into v_count from listing_reports where listing_id = new.listing_id;
  if v_count >= 2 then
    update listings
      set status = 'pending_review', updated_at = now()
      where id = new.listing_id and status = 'published';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_auto_flag_reported on listing_reports;
create trigger trg_auto_flag_reported
  after insert on listing_reports
  for each row execute function auto_flag_reported_listing();

-- Indexes
create index idx_listings_status_channel on listings(status, channel_slug);
create index idx_listings_owner on listings(owner_id);
create index idx_contact_clicks_listing on contact_clicks(listing_id);

-- =========================================================
-- HELPER FUNCTIONS & TRIGGERS
-- =========================================================
create or replace function current_user_role()
returns user_role
language sql stable security definer
set search_path = public
as $$
  select role from profiles where id = auth.uid();
$$;

-- Always default new signups to 'member'
create or replace function handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.email,
    'member'
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- Enforce moderation guardrails on listing writes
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
  select role, verified, is_banned
    into v_role, v_verified, v_banned
    from profiles where id = auth.uid();

  if v_banned then
    raise exception 'Account is banned from posting or editing listings.';
  end if;

  -- Admins bypass moderation restrictions
  if v_role = 'admin' then
    new.updated_at := now();
    return new;
  end if;

  -- Non-admins on INSERT
  if tg_op = 'INSERT' then
    if not v_verified then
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

  -- Non-admins on UPDATE
  if tg_op = 'UPDATE' then
    -- Allow owner to mark their own listing as 'filled' without re-review
    if new.status = 'filled' and old.owner_id = auth.uid() then
      new.approved_by := old.approved_by;
      new.approved_at := old.approved_at;
      new.updated_at := now();
      return new;
    end if;

    -- Any content edit resets status back to pending_review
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

drop trigger if exists trg_guard_listing_write on listings;
create trigger trg_guard_listing_write
  before insert or update on listings
  for each row execute function guard_listing_write();

-- =========================================================
-- ROW LEVEL SECURITY (RLS)
-- =========================================================
alter table profiles enable row level security;
alter table channels enable row level security;
alter table listings enable row level security;
alter table listing_photos enable row level security;
alter table saved_listings enable row level security;
alter table contact_clicks enable row level security;
alter table contact_requests enable row level security;
create policy "Users create own contact requests" on contact_requests
  for insert to authenticated with check (auth.uid() = requester_id);
create policy "Requester, owner or admin reads contact requests" on contact_requests
  for select to authenticated using (
    auth.uid() = requester_id
    or current_user_role() = 'admin'
    or exists (select 1 from listings l where l.id = listing_id and l.owner_id = auth.uid())
  );
create policy "Owner updates contact request status" on contact_requests
  for update to authenticated using (
    current_user_role() = 'admin'
    or exists (select 1 from listings l where l.id = listing_id and l.owner_id = auth.uid())
  );

alter table listing_reports enable row level security;

create policy "Authenticated users submit own reports" on listing_reports
  for insert to authenticated with check (auth.uid() = reporter_id);
create policy "Admin reads all reports" on listing_reports
  for select to authenticated using (current_user_role() = 'admin' or auth.uid() = reporter_id);



-- Channels: readable by everyone
create policy "Public read channels" on channels for select using (true);

-- Profiles
create policy "Read own profile or admin reads all" on profiles
  for select using (auth.uid() = id or current_user_role() = 'admin');
create policy "Public read minimal profile info" on profiles
  for select to authenticated using (true);
create policy "Admin updates profiles" on profiles
  for update using (current_user_role() = 'admin');

-- Listings
create policy "Anyone reads published listings" on listings
  for select using (status = 'published' or owner_id = auth.uid() or current_user_role() = 'admin');
create policy "Members insert own pending listings" on listings
  for insert to authenticated
  with check (auth.uid() = owner_id and status = 'pending_review');
create policy "Owner or admin updates listings" on listings
  for update to authenticated
  using (owner_id = auth.uid() or current_user_role() = 'admin');

-- Listing Photos
create policy "Read photos of visible listings" on listing_photos
  for select using (
    exists (
      select 1 from listings l
      where l.id = listing_id
        and (l.status = 'published' or l.owner_id = auth.uid() or current_user_role() = 'admin')
    )
  );
create policy "Owner or admin manages photos" on listing_photos
  for all to authenticated using (
    exists (
      select 1 from listings l
      where l.id = listing_id
        and (l.owner_id = auth.uid() or current_user_role() = 'admin')
    )
  );

-- Saved Listings
create policy "Users manage own saved listings" on saved_listings
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Contact Clicks
create policy "Authenticated users log clicks" on contact_clicks
  for insert to authenticated with check (true);
create policy "Owner or admin reads clicks" on contact_clicks
  for select to authenticated using (
    current_user_role() = 'admin' or exists (
      select 1 from listings l where l.id = listing_id and l.owner_id = auth.uid()
    )
  );

-- =========================================================
-- SEED PUNE & PCMC CHANNELS
-- =========================================================
insert into channels (city, name, slug) values
  ('pune', 'Baner', 'baner'),
  ('pune', 'Balewadi', 'balewadi'),
  ('pune', 'Aundh', 'aundh'),
  ('pune', 'Kothrud', 'kothrud'),
  ('pune', 'Viman Nagar', 'viman-nagar'),
  ('pune', 'Kharadi', 'kharadi'),
  ('pune', 'Magarpatta City', 'magarpatta-city'),
  ('pcmc', 'Hinjewadi Ph 1', 'hinjewadi-ph-1'),
  ('pcmc', 'Hinjewadi Ph 2', 'hinjewadi-ph-2'),
  ('pcmc', 'Wakad', 'wakad'),
  ('pcmc', 'Pimple Saudagar', 'pimple-saudagar'),
  ('pcmc', 'Pimple Nilakh', 'pimple-nilakh'),
  ('pcmc', 'Ravet', 'ravet'),
  ('pcmc', 'Pimpri', 'pimpri'),
  ('pcmc', 'Chinchwad', 'chinchwad')
on conflict (slug) do nothing;
```

**Storage bucket:** Create a public bucket named `listing-photos` in Supabase Storage (compress images client-side to max `1200px` wide / `< 200 KB` JPEG/WebP before upload to stay inside the 1 GB free tier).

**First Admin setup:** After signing up once with your own email, promote yourself via SQL Editor:
```sql
update profiles set role = 'admin', verified = true where email = 'YOUR_EMAIL_HERE';
```

---


---

## 3.5 Free First-Time Verification (Email 6-Digit OTP + Google OAuth)

Avoid paid SMS OTP / Indian DLT registration in the MVP. Use **Supabase Email 6-Digit OTP** + **Google OAuth** (₹0):

1. In **Supabase Dashboard → Authentication → Email Templates → Confirm Signup / Magic Link**, include `{{ .Token }}` so users receive a **6-digit code** instead of only a link:
   ```html
   <h2>Your Pune &amp; PCMC Flatmates verification code</h2>
   <p>Enter this 6-digit code to verify your account:</p>
   <h1 style="letter-spacing:6px;">{{ .Token }}</h1>
   ```
2. On `/signup` and `/login`, send the code with `supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true, data: { full_name } } })`.
3. Verify the 6-digit code entered by the user with `supabase.auth.verifyOtp({ email, token, type: "email" })`.
4. **Continue with Google button (1-tap verified email):**
   ```ts
   await supabase.auth.signInWithOAuth({
     provider: "google",
     options: { redirectTo: `${window.location.origin}/auth/callback` },
   });
   ```
   Enable Google under **Supabase Dashboard → Authentication → Providers → Google** using your free Google Cloud OAuth Client ID & Secret, and add `src/app/auth/callback/route.ts` to exchange the `code` for a session.
5. **Before public launch:** Supabase's default built-in email sender is strictly rate-limited. Connect a free **Resend** (3,000 emails/mo) or **Brevo** SMTP credential under **Authentication → SMTP Settings**.

---

## 4. Next.js App Router Structure

```text
src/
  app/
    layout.tsx                  # Global layout, metadata, PWA manifest link
    globals.css                 # Tailwind + theme CSS variables
    page.tsx                    # Single unified Browse feed (#pune-pcmc-flatmates) with Area filter
    login/page.tsx              # Continue with Google + Email 6-digit OTP sign-in
    auth/callback/route.ts      # Supabase Google OAuth callback code exchange
    signup/page.tsx             # Creates 'member' account
    # Single unified feed on `/` with `?area=` locality filter (no per-region channels)
    saved/page.tsx              # Member's saved listings
    telegram/page.tsx           # Mirror of approved Telegram posts
    listings/[id]/page.tsx      # Full detail + Call / WhatsApp / Email actions
    publish/page.tsx            # Post new room / edit existing (respects 2-post cap & ban)
    my-listings/page.tsx        # Member's listings + click counts + Mark Filled
    admin/
      page.tsx                  # Admin Approval Queue (Approve & Broadcast / Reject)
      listings/page.tsx         # All listings table (Unpublish / Approve)
      users/page.tsx            # Verify badge + Ban/Unban switch
    api/
      admin/approve/route.ts    # Verify Admin -> publish -> call Telegram Bot API
      admin/reject/route.ts     # Verify Admin -> set rejected + rejection_reason
      listings/[id]/click/route.ts # Log phone/whatsapp/email click
  components/
    AppShell.tsx                # Sidebar (Browse/Publish switch for Member, Admin nav for Admin)
    ListingCard.tsx
    ListingFilters.tsx
    ListingForm.tsx
    ContactButtons.tsx
    LocationMap.tsx             # Reusable inline embedded map iframe component (OpenStreetMap)
    StatusChip.tsx
  lib/
    supabase/client.ts          # Browser client (@supabase/ssr)
    supabase/server.ts          # Server client (@supabase/ssr)
    telegram.ts                 # Helper for sendPhoto / sendMessage
    format.ts                   # INR formatting, labels, slug helpers
public/
  manifest.json                 # PWA manifest (name, icons, standalone display)
  icon-192.png
  icon-512.png
```

---

## 5. Environment Variables (`.env.local` & Vercel)

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
NEXT_PUBLIC_SITE_URL=https://your-app.vercel.app
TELEGRAM_BOT_TOKEN=123456:ABC-DEF...
TELEGRAM_CHANNEL_ID=@pune_flatmates_test
```

*Note: Never expose `TELEGRAM_BOT_TOKEN` with `NEXT_PUBLIC_`.*

---

## 6. Telegram Bot API Contract (`src/lib/telegram.ts`)

When `POST /api/admin/approve` approves a listing:
1. Verify authenticated user has `profiles.role === 'admin'`.
2. Update `listings` (`status = 'published'`, `approved_by = user.id`, `approved_at = now()`, `rejection_reason = null`).
3. If `TELEGRAM_BOT_TOKEN` & `TELEGRAM_CHANNEL_ID` are set (and `telegram_message_id` is null):
   - Use `sendPhoto` (with `photo: firstPhotoPublicUrl`, `caption`, `parse_mode: 'HTML'`, `reply_markup`) if a photo exists; otherwise use `sendMessage`.
   - **Privacy rule:** NEVER include `phone`, `whatsapp`, `email`, or exact `address_line1` in Telegram posts — send only public landmark, locality, pincode, city, state, country.
   - Include the safety line: `⚠️ Never pay token money before visiting in person.`
   - Include an inline keyboard button: `{ text: "View Photos & Contact Owner", url: `${NEXT_PUBLIC_SITE_URL}/listings/${listing.id}` }`.
   - Save returned `result.message_id` to `listings.telegram_message_id`.
   - If Telegram returns an error, keep the listing published and return `{ ok: true, listing, telegramError }`.

---

## 7. Phased Prompts for Google Antigravity

Run these **one phase at a time** (start a fresh task thread per phase) to stay well within Google AI Pro's 5-hour rolling quota:

### Phase 1 — Scaffold, Auth & Supabase Wiring
> Read `ANTIGRAVITY_BUILD_SPEC.md` and `pune-flatmates-prototype.html`. Initialize a Next.js App Router (TypeScript + Tailwind CSS) project configured with `@supabase/ssr`. Implement `lib/supabase/client.ts`, `lib/supabase/server.ts`, `lib/format.ts`, `.env.example`, `/login`, `/signup` (supporting **Google OAuth** + **Supabase Email 6-digit OTP** via `signInWithOtp` / `verifyOtp`), logout action, and the responsive `AppShell` sidebar matching the prototype's unified Member (`Browse` / `Publish` switcher) + Admin navigation. Do not implement Admin approval or Telegram yet.

### Phase 2 — Member Browse & Publish Flows
> Using the existing project and `ANTIGRAVITY_BUILD_SPEC.md`, build the Member **Browse** pages (`/`, `/channels/[slug]`, `/saved`, `/listings/[id]`) using a single unified Pune & PCMC channel with an Area/Locality dropdown filter, room type, gender, max rent, and No Broker filters plus logged Call/WhatsApp/Email contact actions (`POST /api/listings/[id]/click`). Also build `/publish` (with client-side image compression to `<200KB` uploading to `listing-photos`, enforcing the 2-post unverified limit and `is_banned` state) and `/my-listings` (click counts, Edit/Resubmit, Mark Filled). Include full structured address fields (`address_line1` req, `address_line2` opt, `landmark` req, `pincode` 6-digit req, `city` req, `state` req default `Maharashtra`, `country` req default `India`). Build a reusable inline **`LocationMap.tsx`** component that embeds the free **OpenStreetMap** `<iframe>` directly inside the page (toggleable via a **Map** button on each card on `/`, and always shown inline on `/listings/[id]`—no new tab required) (geocode once via Nominatim server-side on submit/approve with User-Agent header and cache `latitude`/`longitude` in Supabase) plus a free **Open in Google Maps** deep link (`https://www.google.com/maps/search/?api=1&query=<lat,lng>`).

### Phase 3 — Admin Console & Telegram Auto-Broadcast
> Using the existing project and `ANTIGRAVITY_BUILD_SPEC.md`, build `src/lib/telegram.ts`, `POST /api/admin/approve` (Admin JWT check -> publish -> Telegram `sendPhoto`/`sendMessage` -> store `telegram_message_id`), `POST /api/admin/reject`, and the `/admin`, `/admin/listings`, `/admin/users` (Verify + Ban toggles), and `/telegram` mirror pages.

### Phase 4 — PWA, QA & Vercel Readiness
> Audit all routes for mobile responsiveness (360px+), empty/error/loading states, and strict Admin/Member access checks. Add `public/manifest.json` + PWA meta tags in `layout.tsx`. Run `npm run build` and fix all TypeScript or lint errors so the repo is ready for one-click Vercel deployment.

---

## 8. Pre-Launch Checklist
- [ ] Run the SQL schema in Supabase SQL Editor and verify all 15 Pune/PCMC channels exist.
- [ ] Create public `listing-photos` bucket in Supabase Storage.
- [ ] Configure `{{ .Token }}` in Supabase Email Templates and connect free Resend/Brevo SMTP for Email 6-digit OTP.
- [ ] Promote your account to `role = 'admin', verified = true` via SQL Editor.
- [ ] Create bot via `@BotFather`, add bot as **Administrator** in your Telegram channel.
- [ ] Add all 5 env vars in Vercel Project Settings and deploy.
- [ ] Test **as a regular Member**: try calling `POST /api/admin/approve` -> must return `403`.
- [ ] Test **3rd listing** as unverified Member -> must be blocked by the 2-post guardrail.
- [ ] Test **Admin Approve** -> verify listing appears in web channel **and** posts to Telegram with working deep link button.
- [ ] Test **Edit live listing** -> verify status resets to `pending_review`.
- [ ] Note: Supabase free projects pause after 7 days of inactivity—add a free weekly ping (e.g., GitHub Actions cron hitting a public read endpoint) to keep it awake.
