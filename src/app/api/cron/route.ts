import { NextResponse } from "next/server";
import { cronAuthorized } from "@/server/cron-auth";
import { runBillingCycle } from "@/server/services/billing";
import { runDeletionCycle } from "@/server/services/church-deletion";
import { moveFilesToStorage } from "@/server/services/files";
import { cleanUpOldRows, recoverStuckJobs } from "@/server/services/jobs";
import { processDueJobs, runPeriodicChecks } from "@/server/services/worker";

export const maxDuration = 60;

/**
 * The daily run (Vercel Cron): everything in /api/cron/jobs, plus overdue
 * follow-up checks, celebrations, plan renewals, church deletion and clean-up.
 * Once a day only: renewals and reminders are daily work.
 */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const recovered = await recoverStuckJobs();
  const jobs = await processDueJobs(100);
  const checks = await runPeriodicChecks();
  // Renewals, reminders and plan endings. Failures here mustn't stop the rest.
  const billing = await runBillingCycle().catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));
  // Deletion reminders, and erasing churches whose 30 days are up.
  const deletion = await runDeletionCycle().catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));
  const cleanup = await cleanUpOldRows().catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));
  // With file storage set up, pictures still in the database move across (also every few minutes, if /api/cron/jobs is scheduled).
  const filesMoved = await moveFilesToStorage(500).catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));
  return NextResponse.json({ ok: true, recovered, jobs, ...checks, billing, deletion, cleanup, filesMoved });
}
