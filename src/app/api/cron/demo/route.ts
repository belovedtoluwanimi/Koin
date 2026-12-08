import { NextResponse } from "next/server";
import { cronAuthorized } from "@/server/cron-auth";
import { rebuildDemo } from "@/server/demo/demo";

export const maxDuration = 300;

/** Nightly (Vercel Cron): rebuilds the public demo church so its dates stay current. */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, ...(await rebuildDemo()) });
  } catch (e) {
    console.error("[koin:demo] rebuild failed", e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
