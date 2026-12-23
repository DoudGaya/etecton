import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
  outputFileTracingIncludes: {
    "/api/export": [
      "./app/fonts/Geist-Regular.ttf",
      "./public/brand/*.png",
      "./public/icons/etecton-apex-192-v1.png",
    ],
    "/api/report-jobs": [
      "./app/fonts/Geist-Regular.ttf",
      "./public/brand/*.png",
      "./public/icons/etecton-apex-192-v1.png",
    ],
    "/api/notifications/deliver": [
      "./app/fonts/Geist-Regular.ttf",
      "./public/brand/*.png",
      "./public/icons/etecton-apex-192-v1.png",
    ],
    "/api/report-jobs/**/*": [
      "./app/fonts/Geist-Regular.ttf",
      "./public/brand/*.png",
      "./public/icons/etecton-apex-192-v1.png",
    ],
  },
  experimental: {
    agentFeedback: true,
    hideLogsAfterAbort: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
