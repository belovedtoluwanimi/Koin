import "server-only";
import { and, asc, eq, isNotNull, lt, lte, or, sql } from "drizzle-orm";
import { after } from "next/server";
import { outsideTenantScope, runAsSystem, type Tx } from "@/server/db";
import { authTokens, memberLoginCodes, memberSessions, notifications, rateLimits, scheduledJobs, sessions } from "@/server/db/schema";

export type JobKind = "send_message" | "notification_email" | "notification_whatsapp" | "notification_push" | "automation_step" | "automation_run_step";

export const MAX_ATTEMPTS = 3;
/** A job still "running" after this long was interrupted (a crash or a timeout) and is picked up again. */
export const STUCK_AFTER_MS = 10 * 60_000;

/**
 * Queues a background job. With `dedupeKey`, a job with the same key for the
 * same church is only ever queued once (later attempts are ignored), so an
 * event that fires twice can't do its work twice.
 */
export async function enqueueJob(tx: Tx, orgId: string, kind: JobKind, payload: Record<string, unknown>, runAt = new Date(), opts: { dedupeKey?: string } = {}) {
  const insert = tx.insert(scheduledJobs).values({ organizationId: orgId, kind, payload, runAt, dedupeKey: opts.dedupeKey ?? null });
  if (opts.dedupeKey) {
    await insert.onConflictDoNothing({ target: [scheduledJobs.organizationId, scheduledJobs.dedupeKey], where: sql`${scheduledJobs.dedupeKey} is not null` });
  } else {
    await insert;
  }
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
      .set({ status: "running", startedAt: new Date(), attempts: sql`${scheduledJobs.attempts} + 1` })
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
          ? { status: attempts >= MAX_ATTEMPTS ? "failed" : "pending", lastError: error.slice(0, 500), runAt: new Date(Date.now() + 5 * 60_000) }
          : { status: "done", lastError: null },
      )
      .where(eq(scheduledJobs.id, id)),
  );
}

/**
 * Jobs left "running" by a worker that crashed or timed out go back in the
 * queue, or fail once they've used all their attempts. Message delivery is
 * protected separately (see deliverMessage), so a retried job never sends a
 * message twice.
 */
export async function recoverStuckJobs(now = new Date()) {
  const cutoff = new Date(now.getTime() - STUCK_AFTER_MS);
  return runAsSystem(async (tx) => {
    const stuck = and(eq(scheduledJobs.status, "running"), or(lt(scheduledJobs.startedAt, cutoff), and(sql`${scheduledJobs.startedAt} is null`, lt(scheduledJobs.createdAt, cutoff))));
    const failed = await tx
      .update(scheduledJobs)
      .set({ status: "failed", lastError: "Stopped while running, and out of attempts." })
      .where(and(stuck, sql`${scheduledJobs.attempts} >= ${MAX_ATTEMPTS}`))
      .returning({ id: scheduledJobs.id });
    const retried = await tx
      .update(scheduledJobs)
      .set({ status: "pending", lastError: "Stopped while running; retrying.", runAt: now })
      .where(stuck)
      .returning({ id: scheduledJobs.id });
    return { retried: retried.length, failed: failed.length };
  });
}

/**
 * Removes rows nobody needs any more, so tables don't grow forever:
 * old rate-limit windows, finished jobs, expired sign-in sessions and
 * links (staff and member app), and notifications read long ago. Never
 * touches church records.
 */
export async function cleanUpOldRows(now = new Date()) {
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
  return runAsSystem(async (tx) => {
    const n = async (q: Promise<unknown[]>) => (await q).length;
    return {
      rateLimits: await n(tx.delete(rateLimits).where(lt(rateLimits.windowStart, ago(1))).returning({ k: rateLimits.key })),
      jobs: await n(
        tx
          .delete(scheduledJobs)
          .where(or(and(eq(scheduledJobs.status, "done"), lt(scheduledJobs.createdAt, ago(30))), and(eq(scheduledJobs.status, "failed"), lt(scheduledJobs.createdAt, ago(90)))))
          .returning({ id: scheduledJobs.id }),
      ),
      sessions: await n(tx.delete(sessions).where(lt(sessions.expiresAt, ago(7))).returning({ id: sessions.id })),
      authTokens: await n(tx.delete(authTokens).where(lt(authTokens.expiresAt, ago(7))).returning({ id: authTokens.id })),
      memberSessions: await n(tx.delete(memberSessions).where(lt(memberSessions.expiresAt, ago(7))).returning({ id: memberSessions.id })),
      memberLoginCodes: await n(tx.delete(memberLoginCodes).where(lt(memberLoginCodes.expiresAt, ago(1))).returning({ id: memberLoginCodes.id })),
      notifications: await n(
        tx
          .delete(notifications)
          .where(and(isNotNull(notifications.readAt), lt(notifications.createdAt, ago(180))))
          .returning({ id: notifications.id }),
      ),
    };
  });
}
