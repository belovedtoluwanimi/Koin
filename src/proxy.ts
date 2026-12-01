import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic gate: bounce visitors without a session cookie away from
 * authenticated areas before rendering. This is NOT the security boundary —
 * every page, action and route handler re-validates the session and the
 * organization membership on the server.
 */
export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has("koin_session");
  if (!hasSession) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(request.nextUrl.pathname + request.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/w/:path*", "/app", "/onboarding", "/account/:path*"],
};
