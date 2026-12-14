import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
  // Mini App открывается во фрейме Telegram Web, поэтому frame-ancestors разрешает только домены Telegram.
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org",
  },
];

const config: NextConfig = {
  // Для своего (в т.ч. российского) хостинга: NEXT_OUTPUT=standalone npm run build → node .next/standalone/server.js
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  poweredByHeader: false,
  outputFileTracingIncludes: { "/api/setup": ["./db/migrations/*.sql"] },
  images: {
    formats: ["image/avif", "image/webp"],
    // Источники фото со свободными лицензиями (используются при подготовке каталога)
    remotePatterns: [
      { protocol: "https", hostname: "upload.wikimedia.org", pathname: "/wikipedia/commons/**" },
      { protocol: "https", hostname: "live.staticflickr.com" },
    ],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default config;
