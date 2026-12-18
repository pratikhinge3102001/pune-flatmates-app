import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pune & PCMC Flatmates",
  description: "Moderated Pune & PCMC flatmates platform with privacy-first contact sharing and Telegram broadcasts.",
  manifest: "/manifest.json",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
