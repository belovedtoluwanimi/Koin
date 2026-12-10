import type { NextConfig } from "next";

// The Content Security Policy is set per request, with a nonce, in src/proxy.ts.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: 'camera=(self), microphone=(), geolocation=(), payment=(self "https://checkout.paystack.com")' },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

/**
 * In production on Vercel, every deployment also gets its own *.vercel.app URL.
 * Sessions are host-only cookies, so a visit through one of those URLs looks
 * signed-out. Redirect any non-canonical host to NEXT_PUBLIC_APP_URL.
 */
const canonicalHost = (() => {
  try {
    return process.env.VERCEL_ENV === "production" && process.env.NEXT_PUBLIC_APP_URL ? new URL(process.env.NEXT_PUBLIC_APP_URL).host : null;
  } catch {
    return null;
  }
})();

const nextConfig: NextConfig = {
  experimental: {
    // Logos are compressed in the browser first; this leaves headroom for multipart overhead.
    serverActions: { bodySizeLimit: "4mb" },
  },
  async redirects() {
    if (!canonicalHost) return [];
    return [
      {
        source: "/:path((?!api/).*)",
        missing: [{ type: "host", value: canonicalHost.replace(/\./g, "\\.") }],
        destination: `https://${canonicalHost}/:path`,
        permanent: false,
      },
    ];
  },
  // Cache Components is intentionally OFF: every workspace page is per-request,
  // tenant-scoped and sensitive; the classic dynamic model guarantees none of
  // it lands in a shared cache. Marketing pages are still statically rendered.
  cacheComponents: false,
  poweredByHeader: false,
  serverExternalPackages: ["postgres"],
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The push service worker must always be fresh, or a fix could take days to reach devices.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Content-Type", value: "application/javascript; charset=utf-8" }] },
    ];
  },
  turbopack: {
    rules: {
      // Tailwind only processes the global stylesheet. A "*.css" glob would also
      // swallow *.module.css files and silently strip CSS-module class exports.
      "globals.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
