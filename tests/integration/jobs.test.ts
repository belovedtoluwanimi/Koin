/** Background jobs: recovery of interrupted jobs, no duplicate jobs, at-most-once delivery, clean-up. */
import { eq, inArray, like } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { runAsSystem, runInTenant } from "@/server/db";
import { messages, rateLimits, scheduledJobs } from "@/server/db/schema";
import { cleanUpOldRows, enqueueJob, recoverStuckJobs } from "@/server/services/jobs";
import { deliverMessage } from "@/server/services/messaging";
import * as peopleSvc from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

let C: TestChurch;
beforeAll(async () => {
  C = await makeChurch("Jobs");
});

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000);

async function job(values: Partial<typeof scheduledJobs.$inferInsert>) {
  const [j] = await runAsSystem((tx) =>
    tx
      .insert(scheduledJobs)
      .values({ organizationId: C.orgId, kind: "automation_step", payload: {}, runAt: new Date(), ...values })
      .returning(),
  );
  return j!;
}
const status = async (id: string) => (await runAsSystem((tx) => tx.select().from(scheduledJobs).where(eq(scheduledJobs.id, id))))[0]!;

describe("interrupted jobs", () => {
  it("are retried, or failed once out of attempts; jobs still running normally are left alone", async () => {
    const stuck = await job({ status: "running", startedAt: minutesAgo(20), attempts: 1 });
    const exhausted = await job({ status: "running", startedAt: minutesAgo(20), attempts: 3 });
    const fresh = await job({ status: "running", startedAt: minutesAgo(1), attempts: 1 });
    await recoverStuckJobs();
    expect((await status(stuck.id)).status).toBe("pending");
    expect((await status(exhausted.id)).status).toBe("failed");
    expect((await status(fresh.id)).status).toBe("running");
  });
});

describe("duplicate jobs", () => {
  it("the same dedupe key is only queued once per church", async () => {
    const key = `test:${Date.now()}`;
    await runInTenant(C.orgId, null, async (tx) => {
      await enqueueJob(tx, C.orgId, "automation_step", { n: 1 }, new Date(Date.now() + 3600_000), { dedupeKey: key });
      await enqueueJob(tx, C.orgId, "automation_step", { n: 2 }, new Date(Date.now() + 3600_000), { dedupeKey: key });
    });
    const rows = await runAsSystem((tx) => tx.select().from(scheduledJobs).where(eq(scheduledJobs.dedupeKey, key)));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.payload).toEqual({ n: 1 });
  });
});

describe("message delivery", () => {
  it("never re-sends a message whose earlier attempt was interrupted", async () => {
    const p = await peopleSvc.createPerson(C.owner, { firstName: "Once", phone: "+234 803 700 0001", whatsappOptIn: true });
    const [m] = await runInTenant(C.orgId, null, (tx) =>
      tx
        .insert(messages)
        .values({ organizationId: C.orgId, personId: p.id, channel: "whatsapp", toAddress: "2348037000001", body: "Hi", status: "queued", deliveryStartedAt: minutesAgo(15) })
        .returning(),
    );
    await deliverMessage(C.orgId, m!.id);
    const [after] = await runInTenant(C.orgId, null, (tx) => tx.select().from(messages).where(eq(messages.id, m!.id)));
    expect(after!.status).toBe("failed");
    expect(after!.statusReason).toMatch(/interrupted/);
  });
});

describe("clean-up", () => {
  it("removes only old rows", async () => {
    const tag = `cleanup-test-${Date.now()}`;
    await runAsSystem((tx) =>
      tx.insert(rateLimits).values([
        { key: `${tag}:old`, count: 1, windowStart: daysAgo(2) },
        { key: `${tag}:new`, count: 1, windowStart: new Date() },
      ]),
    );
    const oldDone = await job({ status: "done", createdAt: daysAgo(40) });
    const newDone = await job({ status: "done" });
    const oldPending = await job({ status: "pending", createdAt: daysAgo(40), runAt: new Date(Date.now() + 86_400_000) });

    await cleanUpOldRows();

    const left = await runAsSystem((tx) => tx.select({ key: rateLimits.key }).from(rateLimits).where(like(rateLimits.key, `${tag}%`)));
    expect(left.map((r) => r.key)).toEqual([`${tag}:new`]);
    const jobs = await runAsSystem((tx) => tx.select({ id: scheduledJobs.id }).from(scheduledJobs).where(inArray(scheduledJobs.id, [oldDone.id, newDone.id, oldPending.id])));
    expect(jobs.map((j) => j.id).sort()).toEqual([newDone.id, oldPending.id].sort());
  });
});
