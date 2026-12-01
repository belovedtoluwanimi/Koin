import "server-only";
import { and, asc, eq, lte, sql } from "drizzle-orm";
import { runAsSystem, type Tx } from "@/server/db";
import { scheduledJobs } from "@/server/db/schema";

export type JobKind = "send_message" | "notification_email" | "automation_step";

export async function enqueueJob(tx: Tx, orgId: string, kind: JobKind, payload: Record<string, unknown>, runAt = new Date()) {
  await tx.insert(scheduledJobs).values({ organizationId: orgId, kind, payload, runAt });
}

export type ClaimedJob = typeof scheduledJobs.$inferSelect;

/** Claims due jobs across all churches with SKIP LOCKED so concurrent workers never double-process. */
export async function claimDueJobs(limit = 25): Promise<ClaimedJob[]> {
  return runAsSystem(async (tx) => {
    const due = await tx
      .select({ id: scheduledJobs.id })
      .from(scheduledJobs)
      .where(and(eq(scheduledJobs.status, "pending"), lte(scheduledJobs.runAt, new Date())))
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
