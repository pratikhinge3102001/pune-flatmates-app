import type { Metadata } from "next";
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
  process.env.NEXT_PUBLIC_SITE_URL || "https://pune-flatmates-app.vercel.app"
).replace(/\/+$/, "");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Pune & PCMC Flatmates — Verified Rooms, Shared Flats & Co-living",
    template: "%s | Pune & PCMC Flatmates",
  },
  description:
    "Find admin-verified rooms, shared flats, and flatmates across Pune & PCMC (Wakad, Baner, Hinjewadi, Kothrud, Viman Nagar, Kharadi) with privacy-first contact sharing.",
  keywords: [
    "Pune flatmates",
    "PCMC flatmates",
    "rooms for rent in Pune",
    "flatmate in Wakad",
    "flatmate in Hinjewadi",
    "flatmate in Baner",
    "no broker rooms Pune",
    "shared flat Pune",
  ],
  openGraph: {
    type: "website",
    url: siteUrl,
    siteName: "Pune & PCMC Flatmates",
    title: "Pune & PCMC Flatmates — Verified Rooms & Flatmates",
    description:
      "Admin-moderated rooms & flatmates across Pune and PCMC with privacy-first contact sharing and real-time Telegram alerts.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Pune & PCMC Flatmates",
    description:
      "Find verified rooms & flatmates across Pune & PCMC with privacy-first contact sharing.",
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
      </body>
    </html>
  );
}
