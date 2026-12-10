import { NextResponse } from "next/server";
import { cronAuthorized } from "@/server/cron-auth";
import { runBillingCycle } from "@/server/services/billing";
import { runDeletionCycle } from "@/server/services/church-deletion";
import { moveFilesToStorage } from "@/server/services/files";
import { cleanUpOldRows, recoverStuckJobs } from "@/server/services/jobs";
import { alertPlatformAdmins, errorsIn } from "@/server/services/ops-alerts";
import { processDueJobs, runPeriodicChecks } from "@/server/services/worker";

export const maxDuration = 60;

/**
 * The daily run (Vercel Cron): everything in /api/cron/jobs, plus overdue
 * follow-up checks, celebrations, plan renewals, church deletion and clean-up.
 * Once a day only: renewals and reminders are daily work. If any part fails,
 * the platform admins get an email (PLATFORM_ADMIN_EMAILS).
 */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    return await dailyRun();
  } catch (e) {
    await alertPlatformAdmins("The daily run stopped", [e instanceof Error ? e.message : String(e)]);
    throw e;
  }
}

async function dailyRun() {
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
  const problems = errorsIn({ billing, deletion, cleanup, filesMoved });
  if (recovered.failed) problems.push(`${recovered.failed} background job(s) stopped mid-run and ran out of retries.`);
  if (problems.length) await alertPlatformAdmins("Parts of the daily run failed", problems);
  return NextResponse.json({ ok: true, recovered, jobs, ...checks, billing, deletion, cleanup, filesMoved });
}
