import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError, ForbiddenError } from "@/server/errors";
import { env } from "@/server/env";

/** JSON error responses that never leak internals. */
export function apiError(e: unknown) {
  if (e instanceof ZodError) return NextResponse.json({ error: "invalid_request", message: e.issues[0]?.message }, { status: 400 });
  if (e instanceof AppError) return NextResponse.json({ error: e.code, message: e.message }, { status: e.status });
  console.error("[koin:api]", e);
  return NextResponse.json({ error: "server_error", message: "Something went wrong." }, { status: 500 });
}

/**
 * CSRF defence for cookie-authenticated mutating API requests: the Origin
 * header must match the app. (Server Actions have Next's own origin check.)
 */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin) throw new ForbiddenError("Cross-site request blocked.");
  const o = new URL(origin);
  if (o.host !== host && o.origin !== new URL(env().NEXT_PUBLIC_APP_URL).origin) throw new ForbiddenError("Cross-site request blocked.");
}

export const noStore = { "Cache-Control": "private, no-store" };
