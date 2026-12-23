import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const rawGoogleVerification = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim();
const googleVerificationToken = rawGoogleVerification
  ? (rawGoogleVerification.match(/content=["']([^"']+)["']/i)?.[1] ??
      rawGoogleVerification.replace(/^google-site-verification=/i, ""))
  : undefined;

const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://punesettle.vercel.app"
).replace(/\/+$/, "");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "PuneSettle — Verified Rooms, PGs, Flatmates & Local Services in Pune & PCMC",
    template: "%s | PuneSettle",
  },
  description:
    "Find admin-verified rooms, PGs, shared flats, flatmates, and trusted local services (maids, cooks, plumbers, electricians) across Pune & PCMC.",
  keywords: [
    "PuneSettle",
    "Pune flatmates",
    "PCMC flatmates",
    "PG in Pune",
    "rooms for rent in Pune",
    "flatmate in Wakad",
    "flatmate in Hinjewadi",
    "flatmate in Baner",
    "no broker rooms Pune",
    "local services Pune",
  ],
  openGraph: {
    type: "website",
    url: siteUrl,
    siteName: "PuneSettle",
    title: "PuneSettle — Verified Rooms, PGs & Local Services in Pune & PCMC",
    description:
      "Admin-moderated rooms, PGs, flatmates & hyperlocal day-to-day services across Pune and PCMC with privacy-first contact sharing.",
  },
  twitter: {
    card: "summary_large_image",
    title: "PuneSettle",
    description:
      "Find verified rooms, PGs, flatmates & local services across Pune & PCMC with privacy-first contact sharing.",
  },
  robots: {
    index: true,
    follow: true,
  },
  verification: googleVerificationToken
    ? { google: googleVerificationToken }
    : undefined,
  manifest: "/manifest.json",
};

const themeScript = `
(function() {
  try {
    var t = localStorage.getItem('pf-theme');
    if (t === 'dark' || (!t && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      document.documentElement.classList.add('dark');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={plusJakarta.className}>
        <AppShell>{children}</AppShell>
        <Analytics />
      </body>
    </html>
  );
}
