import Link from "next/link";

export default function TermsOfServicePage() {
  return (
    <div className="max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 md:p-8 shadow-sm space-y-4 text-sm text-slate-700 dark:text-slate-300">
      <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">Terms of Service</h1>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Last updated: December 2026 &bull; Pune &amp; PCMC Flatmates
      </p>

      <section className="space-y-2">
        <h2 className="font-bold text-base text-slate-900 dark:text-white">1. Platform Purpose</h2>
        <p>
          Pune &amp; PCMC Flatmates is a community platform connecting flat owners, existing tenants, and room seekers
          across Pune and PCMC. All listings are subject to admin review before publication.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-bold text-base text-slate-900 dark:text-white">2. Posting Rules</h2>
        <p>
          You agree to post accurate rent, deposit, vacancy, and location information. Brokers must accurately mark
          brokerage applicability. Spam, duplicate listings, or misleading posts may be rejected or removed by admins.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-bold text-base text-slate-900 dark:text-white">3. Safety &amp; Anti-Scam Notice</h2>
        <p>
          Never pay token money, booking amounts, or gate-pass fees before visiting the property in person and verifying
          the owner/tenant identity. Pune &amp; PCMC Flatmates does not handle rental payments or guarantee third-party
          listings.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-bold text-base text-slate-900 dark:text-white">4. Account Moderation</h2>
        <p>
          Admins reserve the right to unpublish listings or ban accounts that violate community guidelines or receive
          repeated abuse reports.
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
