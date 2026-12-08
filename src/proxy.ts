import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "koin_session";
const THIRTY_DAYS = 60 * 60 * 24 * 30;

/**
 * Optimistic gate: bounce visitors without a session cookie away from
 * authenticated areas before rendering. This is NOT the security boundary —
 * every page, action and route handler re-validates the session and the
 * organization membership on the server.
 *
 * On ordinary page loads (GET) it also renews the cookie's expiry, so active
 * users stay signed in (the database row is renewed by getSessionUser). It
 * never touches the cookie on POSTs, so it can't overwrite a session that a
 * Server Action has just created.
 */
export function proxy(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(request.nextUrl.pathname + request.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }
  const res = NextResponse.next();
  if (request.method === "GET" && !request.headers.has("next-action")) {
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
  matcher: ["/w/:path*", "/app", "/onboarding", "/account/:path*", "/platform", "/networks/:path*"],
};
