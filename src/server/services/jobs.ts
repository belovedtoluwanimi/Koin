import "server-only";
import { and, asc, eq, lte, sql } from "drizzle-orm";
import { after } from "next/server";
import { outsideTenantScope, runAsSystem, type Tx } from "@/server/db";
import { scheduledJobs } from "@/server/db/schema";

export type JobKind = "send_message" | "notification_email" | "automation_step";

export async function enqueueJob(tx: Tx, orgId: string, kind: JobKind, payload: Record<string, unknown>, runAt = new Date()) {
  await tx.insert(scheduledJobs).values({ organizationId: orgId, kind, payload, runAt });
  if (runAt.getTime() <= Date.now()) kickWorker();
}

let lastKick = 0;

/**
 * Processes due jobs once the current request has finished (and its
 * transaction has committed), so notification emails go out right away
 * instead of waiting for the daily cron. With `throttleMs`, it runs at most
 * that often per server instance — used on every action to pick up delayed
 * jobs (scheduled messages, automation delays) whose time has come.
 * Concurrent runs are safe: jobs are claimed with SKIP LOCKED.
 */
export function kickWorker(opts: { throttleMs?: number } = {}) {
  if (opts.throttleMs && Date.now() - lastKick < opts.throttleMs) return;
  lastKick = Date.now();
  try {
    // Usually called mid-transaction: run the worker outside that tenant scope.
    after(() =>
      outsideTenantScope(async () => {
        try {
          const { processDueJobs } = await import("./worker");
          await processDueJobs();
        } catch (e) {
          console.error("[koin:jobs]", e);
        }
      }),
    );
  } catch {
    // Outside a request (scripts, tests): the cron route picks the job up.
  }
}

export type ClaimedJob = typeof scheduledJobs.$inferSelect;

/** Claims due jobs across all churches with SKIP LOCKED so concurrent workers never double-process. */
export async function claimDueJobs(limit = 25): Promise<ClaimedJob[]> {
  return runAsSystem(async (tx) => {
    const due = await tx
      .select({ id: scheduledJobs.id })
      .from(scheduledJobs)
      .where(
        and(
          eq(scheduledJobs.status, "pending"),
          lte(scheduledJobs.runAt, new Date()),
          // A church closed for deletion sends nothing.
          sql`${scheduledJobs.organizationId} not in (select id from organizations where deletion_scheduled_for is not null or deleted_at is not null)`,
        ),
      )
      .orderBy(asc(scheduledJobs.runAt))
      .limit(limit)
      .for("update", { skipLocked: true });
    if (due.length === 0) return [];
    return tx
      .update(scheduledJobs)
      .set({ status: "running", attempts: sql`${scheduledJobs.attempts} + 1` })
      .where(sql`${scheduledJobs.id} in ${due.map((d) => d.id)}`)
      .returning();
  });
}

export async function finishJob(id: string, error?: string, attempts = 1) {
  await runAsSystem((tx) =>
    tx
      .update(scheduledJobs)
      .set(
        error
          ? { status: attempts >= 3 ? "failed" : "pending", lastError: error.slice(0, 500), runAt: new Date(Date.now() + 5 * 60_000) }
          : { status: "done", lastError: null },
      )
      .where(eq(scheduledJobs.id, id)),
  );
}
