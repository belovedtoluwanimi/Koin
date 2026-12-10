import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "koin_session";
const THIRTY_DAYS = 60 * 60 * 24 * 30;

/** Areas that need a signed-in user. Everything else is public. */
const PROTECTED = [/^\/w(\/|$)/, /^\/app$/, /^\/onboarding$/, /^\/account(\/|$)/, /^\/platform$/, /^\/networks(\/|$)/];

/**
 * Content Security Policy with a fresh nonce per request. Only scripts that
 * carry the nonce (Next.js adds it to its own scripts) or that those scripts
 * load ('strict-dynamic') may run, so an injected <script> or inline handler
 * is refused. The Paystack hosts are listed for older browsers that don't
 * understand 'strict-dynamic'.
 */
function contentSecurityPolicy(nonce: string): string {
  const dev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://js.paystack.co https://applepay.cdn-apple.com https://pay.google.com${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' https://api.paystack.co",
    "frame-src https://checkout.paystack.com https://pay.google.com",
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

/**
 * Runs on every page request:
 *
 * 1. Sets the Content Security Policy (see above).
 * 2. Optimistic gate: bounces visitors without a session cookie away from
 *    signed-in areas before rendering. This is NOT the security boundary —
 *    every page, action and route handler re-validates the session and the
 *    organization membership on the server.
 * 3. On ordinary page loads (GET) of signed-in areas it renews the cookie's
 *    expiry, so active users stay signed in (the database row is renewed by
 *    getSessionUser). It never touches the cookie on POSTs, so it can't
 *    overwrite a session that a Server Action has just created.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isProtected = PROTECTED.some((re) => re.test(pathname));
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (isProtected && !token) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + request.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = contentSecurityPolicy(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set("Content-Security-Policy", csp);

  if (isProtected && token && request.method === "GET" && !request.headers.has("next-action")) {
    res.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: THIRTY_DAYS,
    });
  }
  return res;
}

export const config = {
  matcher: [
    {
      // Every page except API routes, build assets and the files in public/.
      source: "/((?!api|_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|robots.txt|sitemap.xml|.*\\.(?:png|jpg|jpeg|svg|ico|webp|txt|xml|json|js)$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
