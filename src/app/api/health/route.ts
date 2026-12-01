import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Postgres error code (Drizzle wraps driver errors; the code is on `cause`). */
function pgCode(e: unknown): string {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.cause?.code ?? err?.code ?? "unknown";
}

/**
 * Health check for uptime monitors and deployment debugging.
 * Reports only a status category and an error code — never messages,
 * connection strings or secrets.
 */
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  let env: typeof import("@/server/env");
  try {
    env = await import("@/server/env");
    env.env();
  } catch (e) {
    const fields = e instanceof Error ? (e.message.match(/environment: (.*)\. See/)?.[1] ?? "unknown") : "unknown";
    return NextResponse.json({ status: "error", database: "misconfigured", invalidEnv: fields }, { status: 503, headers });
  }
  try {
    const { db } = await import("@/server/db");
    await db().execute(sql`select 1`);
  } catch (e) {
    const code = pgCode(e);
    return NextResponse.json({ status: "error", database: "unreachable", code }, { status: 503, headers });
  }
  try {
    const { db } = await import("@/server/db");
    const rows = await db().execute<{ n: number }>(sql`select count(*)::int as n from permissions`);
    if (!Number(rows[0]?.n)) return NextResponse.json({ status: "error", database: "not_seeded_reference_data" }, { status: 503, headers });
  } catch (e) {
    const code = pgCode(e);
    return NextResponse.json({ status: "error", database: code === "42P01" ? "not_migrated" : "query_failed", code }, { status: 503, headers });
  }
  return NextResponse.json({ status: "ok", database: "ok" }, { headers });
}
