/** Follow-up outcomes: what happened on each follow-up, the call list, escalation and the team report. */
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { systemCtx } from "@/server/authz/context";
import { runInTenant } from "@/server/db";
import { followUpStages, followUpTasks, followUps, notifications, organizationSettings, people } from "@/server/db/schema";
import { listActivities } from "@/server/services/activity";
import { getAttention } from "@/server/services/attention";
import * as fu from "@/server/services/followup";
import { updatePerson } from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

let C: TestChurch;
beforeAll(async () => {
  C = await makeChurch("Outcomes");
});

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);

async function visitor(firstName: string, assignee: string) {
  const v = await fu.createVisitor(C.owner, { firstName, lastName: "Visitor", phone: `+234 803 ${String(Date.now()).slice(-7)}`, assignedToId: assignee });
  const { followUp, tasks } = await fu.getFollowUpForPerson(C.owner, v.personId);
  return { personId: v.personId, followUp: followUp!, task: tasks.find((t) => t.status === "pending")! };
}
const journey = (id: string) => runInTenant(C.orgId, null, async (tx) => (await tx.select().from(followUps).where(eq(followUps.id, id)))[0]!);
const tasksFor = (personId: string) => runInTenant(C.orgId, null, (tx) => tx.select().from(followUpTasks).where(eq(followUpTasks.personId, personId)));

describe("recording what happened", () => {
  it("an attempt (no answer) doesn't count as contact or move the journey, and suggests trying again tomorrow", async () => {
    const worker = await C.member("followup_team", "Caller");
    const v = await visitor("Nobody", worker.userId);
    const before = await journey(v.followUp.id);

    const r = await fu.completeTask(worker, v.task.id, { result: "no_answer", advance: true });
    expect(r.nextTaskId).toBeTruthy();
    const after = await journey(v.followUp.id);
    expect(after.stageId).toBe(before.stageId);
    expect(after.lastContactAt).toEqual(before.lastContactAt);

    const all = await tasksFor(v.personId);
    expect(all.find((t) => t.id === v.task.id)!.result).toBe("no_answer");
    const retry = all.find((t) => t.id === r.nextTaskId)!;
    expect(retry.title).toBe("Try again");
    expect(retry.assignedToId).toBe(worker.userId);
    expect(retry.dueAt.getTime() - Date.now()).toBeGreaterThan(23 * 3600_000);

    const timeline = await listActivities(C.owner, { personId: v.personId, permissions: C.owner.permissions });
    expect(timeline.map((t) => t.summary)).toContain(`Follow-up completed — ${v.task.title}: No answer`);
  });

  it("reaching them updates last contact and can advance the journey; no next try unless asked", async () => {
    const worker = await C.member("followup_team", "Reacher");
    const v = await visitor("Reached", worker.userId);
    const r = await fu.completeTask(worker, v.task.id, { result: "reached", outcome: "Coming Sunday", advance: true });
    expect(r.nextTaskId).toBeNull();
    const after = await journey(v.followUp.id);
    expect(after.stageId).not.toBe(v.followUp.stageId);
    expect(after.lastContactAt).toBeInstanceOf(Date);
  });

  it("the person can override the suggested next try", async () => {
    const worker = await C.member("followup_team", "Overrider");
    const v = await visitor("Voicemail", worker.userId);
    const r = await fu.completeTask(worker, v.task.id, { result: "voicemail", nextInDays: null });
    expect(r.nextTaskId).toBeNull();
  });

  it("a wrong number flags the phone, and correcting the number clears it", async () => {
    const worker = await C.member("followup_team", "Flagger");
    const v = await visitor("Wrong", worker.userId);
    await fu.completeTask(worker, v.task.id, { result: "wrong_number" });
    const flagged = await runInTenant(C.orgId, null, async (tx) => (await tx.select().from(people).where(eq(people.id, v.personId)))[0]!);
    expect(flagged.phoneFlaggedAt).toBeInstanceOf(Date);

    await updatePerson(C.owner, v.personId, { lastName: "Still wrong" });
    const unchanged = await runInTenant(C.orgId, null, async (tx) => (await tx.select().from(people).where(eq(people.id, v.personId)))[0]!);
    expect(unchanged.phoneFlaggedAt).toBeInstanceOf(Date);

    await updatePerson(C.owner, v.personId, { phone: "+234 803 111 2222" });
    const fixed = await runInTenant(C.orgId, null, async (tx) => (await tx.select().from(people).where(eq(people.id, v.personId)))[0]!);
    expect(fixed.phoneFlaggedAt).toBeNull();
  });

  it("rejects an unknown outcome", async () => {
    const worker = await C.member("followup_team", "Typo");
    const v = await visitor("Typo", worker.userId);
    await expect(fu.completeTask(worker, v.task.id, { result: "maybe" })).rejects.toThrow(/Choose what happened/);
  });
});

describe("the call list", () => {
  it("shows my follow-ups due by the end of today, oldest first, with the stage script and earlier outcomes", async () => {
    const worker = await C.member("followup_team", "Lister");
    const other = await C.member("followup_team", "Someone else");
    const v = await visitor("Listed", worker.userId);
    await runInTenant(C.orgId, null, (tx) => tx.update(followUpStages).set({ script: "Hi {{first_name}}, thanks for visiting!" }).where(eq(followUpStages.id, v.followUp.stageId)));
    // An earlier attempt, then today's retry (backdated to be overdue).
    const first = await fu.completeTask(worker, v.task.id, { result: "no_answer" });
    await runInTenant(C.orgId, null, (tx) => tx.update(followUpTasks).set({ dueAt: hoursAgo(2) }).where(eq(followUpTasks.id, first.nextTaskId!)));
    const p = await visitor("Later", worker.userId);
    await runInTenant(C.orgId, null, (tx) => tx.update(followUpTasks).set({ dueAt: new Date(Date.now() + 3 * 86400_000) }).where(eq(followUpTasks.id, p.task.id)));
    const theirs = await visitor("Theirs", other.userId);

    const queue = await fu.callQueue(worker);
    const ids = queue.map((q) => q.id);
    expect(ids).toContain(first.nextTaskId);
    expect(ids).not.toContain(p.task.id);
    expect(ids).not.toContain(theirs.task.id);
    const entry = queue.find((q) => q.id === first.nextTaskId)!;
    expect(entry.script).toBe("Hi {{first_name}}, thanks for visiting!");
    expect(entry.history[0]!.result).toBe("no_answer");
    expect(queue.map((q) => q.dueAt.getTime())).toEqual([...queue.map((q) => q.dueAt.getTime())].sort((a, b) => a - b));
  });

  it("call scripts are saved per stage, and only by people who manage the church", async () => {
    const stages = await fu.listStages(C.owner);
    await fu.saveStageScripts(C.owner, [{ id: stages[0]!.id, script: "  Hello {{first_name}}  " }, { id: stages[1]!.id, script: "" }]);
    const after = await fu.listStages(C.owner);
    expect(after[0]!.script).toBe("Hello {{first_name}}");
    expect(after[1]!.script).toBeNull();
    const worker = await C.member("followup_team", "No scripts");
    await expect(fu.saveStageScripts(worker, [{ id: stages[0]!.id, script: "x" }])).rejects.toThrow();
  });
});

describe("escalation", () => {
  it("tells follow-up leaders once when a follow-up is still undone hours after it was due; rescheduling resets it", async () => {
    const E = await makeChurch("Escalation");
    const leader = await E.member("followup_leader", "Leader");
    const worker = await E.member("followup_team", "Slow");
    await runInTenant(E.orgId, null, (tx) => tx.update(organizationSettings).set({ escalateAfterHours: 24 }).where(eq(organizationSettings.organizationId, E.orgId)));
    const v = await fu.createVisitor(E.owner, { firstName: "Waiting", phone: "+234 803 444 0000", assignedToId: worker.userId });
    const late = await fu.createTask(E.owner, { personId: v.personId, title: "Late call", dueAt: hoursAgo(30), assignedToId: worker.userId });
    const recent = await fu.createTask(E.owner, { personId: v.personId, title: "Recent call", dueAt: hoursAgo(5), assignedToId: worker.userId });

    expect(await fu.processEscalations(systemCtx(E.orgId))).toBe(1);
    expect(await fu.processEscalations(systemCtx(E.orgId))).toBe(0);
    const notes = await runInTenant(E.orgId, null, (tx) => tx.select().from(notifications).where(and(eq(notifications.userId, leader.userId), eq(notifications.organizationId, E.orgId))));
    expect(notes.some((n) => n.title === "Needs a hand: Waiting")).toBe(true);
    expect((await fu.listTasks(leader, "escalated")).map((t) => t.id)).toEqual([late.id]);
    expect((await getAttention(leader)).find((a) => a.key === "followup.escalated")?.count).toBe(1);
    // Volunteers don't see the leaders' escalation item.
    expect((await getAttention(worker)).find((a) => a.key === "followup.escalated")).toBeUndefined();

    await fu.rescheduleTask(E.owner, late.id, new Date(Date.now() + 86400_000));
    expect(await fu.listTasks(leader, "escalated")).toHaveLength(0);
    expect(recent.id).toBeTruthy();
  });
});

describe("team report", () => {
  it("counts each person's open, overdue and completed follow-ups, and how they went", async () => {
    const R = await makeChurch("Report");
    const a = await R.member("followup_team", "Ada");
    const b = await R.member("followup_team", "Bola");
    const p1 = await fu.createVisitor(R.owner, { firstName: "One", assignedToId: a.userId });
    const t1 = (await fu.getFollowUpForPerson(R.owner, p1.personId)).tasks[0]!;
    await fu.completeTask(a, t1.id, { result: "reached" });
    const t2 = await fu.createTask(R.owner, { personId: p1.personId, title: "Second", dueAt: hoursAgo(1), assignedToId: a.userId });
    await fu.completeTask(a, t2.id, { result: "no_answer", nextInDays: null });
    await fu.createTask(R.owner, { personId: p1.personId, title: "Overdue", dueAt: hoursAgo(3), assignedToId: b.userId });

    const report = await fu.followUpWorkerReport(R.owner, hoursAgo(24));
    const ada = report.find((r) => r.userId === a.userId)!;
    expect(ada).toMatchObject({ completed: 2, reached: 1, overdue: 0 });
    expect(ada.results).toEqual({ reached: 1, no_answer: 1 });
    const bola = report.find((r) => r.userId === b.userId)!;
    expect(bola).toMatchObject({ open: 1, overdue: 1, completed: 0 });
    // Most overdue first.
    expect(report[0]!.userId).toBe(b.userId);
    await expect(fu.followUpWorkerReport(a, hoursAgo(24))).rejects.toThrow();
  });
});
