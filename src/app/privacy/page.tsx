import Link from "next/link";

export default function PrivacyPolicyPage() {
  return (
    <div className="max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 md:p-8 shadow-sm space-y-4 text-sm text-slate-700 dark:text-slate-300">
      <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">Privacy Policy</h1>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Last updated: December 2026 &bull; Pune &amp; PCMC Flatmates
      </p>

      <section className="space-y-2">
        <h2 className="font-bold text-base text-slate-900 dark:text-white">1. Information We Collect</h2>
        <p>
          When you sign up or sign in using Email/Password or Google OAuth, we store your name, email address, and
          optional profile photo to create your member account. When you post a room listing or seeker profile, we store
          the listing details, photos, and contact information you choose to provide.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-bold text-base text-slate-900 dark:text-white">2. Privacy-First Contact Sharing</h2>
        <p>
          Exact flat numbers, phone numbers, WhatsApp numbers, and email addresses on room listings are hidden from
          public feeds and Telegram broadcasts by default. They are shared only when you approve a seeker&apos;s contact
          request (or if you choose to make contact details public).
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-bold text-base text-slate-900 dark:text-white">3. How We Use Data</h2>
        <p>
          Your information is used solely to authenticate your account, moderate and display flatmate listings, and
          enable direct communication between room seekers and flat owners. We do not sell your personal data to third
          parties.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-bold text-base text-slate-900 dark:text-white">4. Account &amp; Data Removal</h2>
        <p>
          You can edit or mark your listings as filled from <strong>My Posts</strong>, pause or delete your seeker
          profile from <strong>Seekers</strong>, or contact the site administrator to request account removal.
        </p>
      </section>

      <div className="pt-2">
        <Link href="/" className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline">
          ← Back to Browse
        </Link>
      </div>
    </div>
  );
}
