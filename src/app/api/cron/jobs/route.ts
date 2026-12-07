import { NextResponse } from "next/server";
import { cronAuthorized } from "@/server/cron-auth";
import { recoverStuckJobs } from "@/server/services/jobs";
import { processDueJobs, runEscalations } from "@/server/services/worker";

export const maxDuration = 60;

/**
 * Delivers what's due: scheduled messages, broadcasts and delayed automation
 * steps, recovers interrupted jobs and escalates late follow-ups. Safe to call every few minutes (by an
 * external scheduler with the same CRON_SECRET); it does no billing or
 * deletion work.
 */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const recovered = await recoverStuckJobs();
  let processed = 0;
  // Keep going while there's work, within the time limit.
  const until = Date.now() + 45_000;
  for (let n = await processDueJobs(50); n > 0 && Date.now() < until; n = await processDueJobs(50)) processed += n;
  const escalated = await runEscalations();
  return NextResponse.json({ ok: true, recovered, processed, escalated });
}
