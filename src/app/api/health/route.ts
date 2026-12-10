import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { cronAuthorized } from "@/server/cron-auth";

export const dynamic = "force-dynamic";

/** Postgres error code (Drizzle wraps driver errors; the code is on `cause`). */
function pgCode(e: unknown): string {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.cause?.code ?? err?.code ?? "unknown";
}

/** Cloud region in the database hostname (e.g. "eu-central-1" for Neon/AWS). Not secret. */
function dbRegion(url: string | undefined): string | null {
  try {
    const host = new URL(url ?? "").hostname;
    return host.match(/\.([a-z]{2}-[a-z]+-\d)\./)?.[1] ?? (host === "localhost" ? "local" : null);
  } catch {
    return null;
  }
}

/**
 * Health check for uptime monitors and deployment debugging. Reports status
 * categories, the database region and round-trip latency, the app's own
 * region, which email provider is active and whether payments are in test or
 * live mode — never messages or secrets.
 *
 * The public answer is only "ok" or "error" (enough for an uptime monitor).
 * The details need `Authorization: Bearer <CRON_SECRET>`, so strangers can't
 * learn how the service is set up.
 */
export async function GET(req: Request) {
  const res = await check();
  let detailed = false;
  try {
    detailed = cronAuthorized(req);
  } catch {
    // Configuration is broken; the public answer below still says "error".
  }
  if (detailed) return res;
  const body = (await res.json()) as { status: string };
  return NextResponse.json({ status: body.status }, { status: res.status, headers: { "Cache-Control": "no-store" } });
}

async function check() {
  const headers = { "Cache-Control": "no-store" };
  const appRegion = process.env.VERCEL_REGION ?? null;
  const region = dbRegion(process.env.DATABASE_URL);
  let env: typeof import("@/server/env");
  try {
    env = await import("@/server/env");
    env.env();
  } catch (e) {
    const fields = e instanceof Error ? (e.message.match(/environment: (.*)\. See/)?.[1] ?? "unknown") : "unknown";
    return NextResponse.json({ status: "error", database: "misconfigured", invalidEnv: fields }, { status: 503, headers });
  }
  const { emailProvider } = await import("@/server/email");
  const { paystackMode } = await import("@/server/integrations/paystack");
  const e = env.env();
  const meta = {
    appRegion,
    dbRegion: region,
    email: emailProvider(),
    // Configuration flags only — never the values.
    payments: paystackMode(),
    pilotAdmins: !!e.PLATFORM_ADMIN_EMAILS,
    cron: !!e.CRON_SECRET,
    encryption: !!e.ENCRYPTION_KEY,
  };
  let latencyMs = 0;
  try {
    const { db } = await import("@/server/db");
    await db().execute(sql`select 1`);
    const t0 = performance.now();
    await db().execute(sql`select 1`);
    latencyMs = Math.round(performance.now() - t0);
  } catch (e) {
    return NextResponse.json({ status: "error", database: "unreachable", code: pgCode(e), ...meta }, { status: 503, headers });
  }
  try {
    const { db } = await import("@/server/db");
    const rows = await db().execute<{ n: number }>(sql`select count(*)::int as n from permissions`);
    if (!Number(rows[0]?.n)) return NextResponse.json({ status: "error", database: "not_seeded_reference_data", ...meta }, { status: 503, headers });
  } catch (e) {
    const code = pgCode(e);
    return NextResponse.json({ status: "error", database: code === "42P01" ? "not_migrated" : "query_failed", code, ...meta }, { status: 503, headers });
  }
  return NextResponse.json({ status: "ok", database: "ok", dbLatencyMs: latencyMs, ...meta }, { headers });
}
