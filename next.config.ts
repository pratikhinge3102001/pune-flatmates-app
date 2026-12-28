import type { NextConfig } from "next";

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://va.vercel-scripts.com",
  "style-src 'self' 'unsafe-inline' https://unpkg.com https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https://*.supabase.co",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://va.vercel-scripts.com https://vitals.vercel-insights.com",
  "frame-src 'self' https://www.openstreetmap.org https://maps.google.com https://www.google.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  async redirects() {
    const nonWellKnown = "/:path((?!\\.well-known/assetlinks\\.json).*)";
    return [
      {
        source: nonWellKnown,
        has: [{ type: "host", value: "punesettle.vercel.app" }],
        destination: "https://indiasettle.vercel.app/:path",
        permanent: true,
      },
      {
        source: nonWellKnown,
        has: [{ type: "host", value: "pune-flatmates-app.vercel.app" }],
        destination: "https://indiasettle.vercel.app/:path",
        permanent: true,
      },
      {
        source: nonWellKnown,
        has: [{ type: "host", value: "punesettle-punepcmcflatmets.vercel.app" }],
        destination: "https://indiasettle.vercel.app/:path",
        permanent: true,
      },
      {
        source: nonWellKnown,
        has: [{ type: "host", value: "punesettle-git-main-punepcmcflatmets.vercel.app" }],
        destination: "https://indiasettle.vercel.app/:path",
        permanent: true,
      },
      {
        source: "/jobs",
        destination: "/",
        permanent: true,
      },
      {
        source: "/jobs/:path*",
        destination: "/",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
