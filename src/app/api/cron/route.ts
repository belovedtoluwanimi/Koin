import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { env } from "@/server/env";
import { runBillingCycle } from "@/server/services/billing";
import { runDeletionCycle } from "@/server/services/church-deletion";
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

/** Vercel Cron: delivers scheduled messages, runs delayed automation steps, flags overdue follow-ups, renews plans, deletes churches. */
export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const jobs = await processDueJobs(100);
  const checks = await runPeriodicChecks();
  // Renewals, reminders and plan endings. Failures here mustn't stop the rest.
  const billing = await runBillingCycle().catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));
  // Deletion reminders, and erasing churches whose 30 days are up.
  const deletion = await runDeletionCycle().catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));
  return NextResponse.json({ ok: true, jobs, ...checks, billing, deletion });
}
