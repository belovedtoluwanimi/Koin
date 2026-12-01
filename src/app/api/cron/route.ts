import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { env } from "@/server/env";
import { processDueJobs, runPeriodicChecks } from "@/server/services/worker";

export const maxDuration = 60;

function authorized(req: Request) {
  const secret = env().CRON_SECRET;
  const header = req.headers.get("authorization") ?? "";
  if (!secret) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Vercel Cron: delivers scheduled messages, runs delayed automation steps, flags overdue follow-ups. */
export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const jobs = await processDueJobs(100);
  const checks = await runPeriodicChecks();
  return NextResponse.json({ ok: true, jobs, ...checks });
}
