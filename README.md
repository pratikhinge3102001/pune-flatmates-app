# Pune & PCMC Flatmates — Next.js + Supabase + Telegram Starter

Run locally in under 5 minutes.

## 1. Install dependencies
```bash
npm install
```

## 2. Configure `.env.local`
Open `.env.local` (already created with blank keys) and fill in:
```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
NEXT_PUBLIC_SITE_URL=http://localhost:3000
TELEGRAM_BOT_TOKEN=YOUR_BOTFATHER_TOKEN
TELEGRAM_CHANNEL_ID=@pune_flatmates_test
```

## 3. Set up Supabase
1. Create a free project at [supabase.com](https://supabase.com).
2. Run **`supabase/schema.sql`** in the Supabase **SQL Editor**.
3. Create a public Storage bucket named **`listing-photos`**.
4. Under **Authentication → Providers**, enable **Email** (disable **Confirm email** if you want immediate JWT sign-in on signup without clicking a confirmation link) and **Google** (for the Continue with Google button).
5. Under **Authentication → URL Configuration**, add `http://localhost:3000/auth/callback` (and your production `/auth/callback` URL) to **Redirect URLs**.
6. Sign up once in the app, then promote yourself to Admin in SQL Editor:
   ```sql
   update profiles set role = 'admin', verified = true where email = 'YOUR_EMAIL';
   ```

## 4. Start localhost
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).
