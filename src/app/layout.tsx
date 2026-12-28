import type { Metadata, Viewport } from "next";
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
  process.env.NEXT_PUBLIC_SITE_URL || "https://indiasettle.vercel.app"
).replace(/\/+$/, "");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "IndiaSettle — Zero-Brokerage Flats, PGs, Flatmates & Local Services Across India",
    template: "%s | IndiaSettle",
  },
  description:
    "Find admin-verified flats, shared rooms, PGs, flatmates, and 1,400+ trusted local services (maids, cooks, tiffins, plumbers, electricians) across Pune, Bengaluru, Mumbai, Hyderabad, Delhi NCR, Chennai & All India.",
  keywords: [
    "IndiaSettle",
    "flatmates India",
    "no broker rooms India",
    "PG in Pune",
    "PG in Bengaluru",
    "PG in Mumbai",
    "PG in Hyderabad",
    "PG in Delhi NCR",
    "flatmates Pune",
    "flatmates Bengaluru",
    "flatmates Mumbai",
    "local services India",
    "cook maid tiffin near me",
  ],
  openGraph: {
    type: "website",
    url: siteUrl,
    siteName: "IndiaSettle",
    title: "IndiaSettle — Verified Flats, PGs & Local Services Across India",
    description:
      "Admin-moderated flats, PGs, flatmates, secure in-app chat & trusted local services across major Indian cities.",
  },
  twitter: {
    card: "summary_large_image",
    title: "IndiaSettle — All-India Flats, PGs & Local Services",
    description:
      "Find verified flats, PGs, flatmates & local services across Pune, Bengaluru, Mumbai, Hyderabad, Delhi NCR & All India.",
  },
  robots: {
    index: true,
    follow: true,
  },
  verification: googleVerificationToken
    ? { google: googleVerificationToken }
    : undefined,
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "IndiaSettle",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0f766e" },
    { media: "(prefers-color-scheme: dark)", color: "#0f172a" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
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
