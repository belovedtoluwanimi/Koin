/** Automation studio: once per event, conditions, retries without repeats, delayed steps, permissions and plan limits. */
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { runInTenant } from "@/server/db";
import { automationRuns, automations, discipleshipParticipants, discipleshipPathways, followUpTasks, notifications, people, scheduledJobs, type AutomationConditions, type AutomationStep } from "@/server/db/schema";
import { ForbiddenError, LimitError } from "@/server/errors";
import { matches, retryRun, runDelayedStep } from "@/server/services/automation-engine";
import * as studio from "@/server/services/automations";
import { createPerson, updatePerson } from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

async function addAutomation(C: TestChurch, trigger: string, steps: AutomationStep[], conditions: AutomationConditions = {}, isEnabled = true) {
  return runInTenant(C.orgId, null, async (tx) => {
    const [a] = await tx
      .insert(automations)
      .values({ organizationId: C.orgId, name: `Test ${trigger}`, trigger: trigger as "became_member", steps, conditions, isEnabled })
      .returning();
    return a!;
  });
}
const runsOf = (C: TestChurch, automationId: string) => runInTenant(C.orgId, null, (tx) => tx.select().from(automationRuns).where(eq(automationRuns.automationId, automationId)));
const tagsOf = async (C: TestChurch, personId: string) => (await runInTenant(C.orgId, null, (tx) => tx.select({ tags: people.tags }).from(people).where(eq(people.id, personId))))[0]!.tags;

describe("conditions", () => {
  const p = { status: "member", tags: ["choir"], groupKinds: ["house_fellowship"], dateOfBirth: "2000-06-01" };
  it("match on status, tag, group and age; an unknown age never matches an age rule", () => {
    expect(matches({}, p, "2026-12-07")).toBe(true);
    expect(matches({ statuses: ["member"], tag: "choir", groupKind: "house_fellowship", ageMin: 18, ageMax: 30 }, p, "2026-12-07")).toBe(true);
    expect(matches({ statuses: ["visitor"] }, p, "2026-12-07")).toBe(false);
    expect(matches({ tag: "ushers" }, p, "2026-12-07")).toBe(false);
    expect(matches({ groupKind: "none" }, p, "2026-12-07")).toBe(false);
    expect(matches({ groupKind: "none" }, { ...p, groupKinds: [] }, "2026-12-07")).toBe(true);
    expect(matches({ ageMax: 25 }, p, "2026-12-07")).toBe(false);
    expect(matches({ ageMin: 18 }, { ...p, dateOfBirth: null }, "2026-12-07")).toBe(false);
  });
});

describe("automation engine", () => {
  it("runs once per person and event, even if the event repeats", async () => {
    const C = await makeChurch("Once");
    await C.member("pastor", "Pastor P");
    const a = await addAutomation(C, "became_member", [
      { type: "add_tag", tag: "New-Member" },
      { type: "notify_role", roleKey: "pastor", message: "Say hello" },
    ]);
    const person = await createPerson(C.owner, { firstName: "Ada", status: "regular" });
    await updatePerson(C.owner, person.id, { status: "member" });
    await updatePerson(C.owner, person.id, { status: "regular" });
    await updatePerson(C.owner, person.id, { status: "member" });

    const runs = await runsOf(C, a.id);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ status: "ok", personId: person.id });
    expect(runs[0]!.log.map((l) => l.status)).toEqual(["ok", "ok"]);
    expect(await tagsOf(C, person.id)).toEqual(["new-member"]);
    const notes = await runInTenant(C.orgId, null, (tx) => tx.select().from(notifications).where(and(eq(notifications.organizationId, C.orgId), eq(notifications.type, "automation"))));
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ body: "Say hello" });
  });

  it("skips people who don't match, and switched-off automations never run", async () => {
    const C = await makeChurch("Match");
    const adults = await addAutomation(C, "became_member", [{ type: "add_tag", tag: "adult" }], { ageMin: 18 });
    const off = await addAutomation(C, "became_member", [{ type: "add_tag", tag: "never" }], {}, false);
    const noAge = await createPerson(C.owner, { firstName: "Bisi", status: "regular" });
    const grown = await createPerson(C.owner, { firstName: "Chidi", status: "regular", dateOfBirth: "1990-03-04" });
    await updatePerson(C.owner, noAge.id, { status: "member" });
    await updatePerson(C.owner, grown.id, { status: "member" });

    expect((await runsOf(C, adults.id)).map((r) => r.personId)).toEqual([grown.id]);
    expect(await runsOf(C, off.id)).toHaveLength(0);
    expect(await tagsOf(C, noAge.id)).toEqual([]);
    expect(await tagsOf(C, grown.id)).toEqual(["adult"]);
  });

  it("logs a failed step, keeps the rest, and a retry repeats only what failed", async () => {
    const C = await makeChurch("Retry");
    const pathwayId = "7d1f0c2e-5b7a-4c1e-9d3f-2a6b8c4e0f11";
    const a = await addAutomation(C, "became_member", [
      { type: "create_task", title: "Welcome to membership", method: "call", dueInHours: 24 },
      { type: "enrol_pathway", pathwayId },
    ]);
    const person = await createPerson(C.owner, { firstName: "Dayo", status: "regular" });
    // The pathway doesn't exist yet, so the second step fails.
    await updatePerson(C.owner, person.id, { status: "member" });

    const [run] = await runsOf(C, a.id);
    expect(run!.status).toBe("failed");
    expect(run!.log.map((l) => l.status)).toEqual(["ok", "failed"]);
    expect(run!.log[1]!.detail).toBe("That pathway no longer exists");

    await runInTenant(C.orgId, null, (tx) => tx.insert(discipleshipPathways).values({ id: pathwayId, organizationId: C.orgId, name: "Foundations" }));
    expect(await retryRun(C.owner, run!.id)).toBe("ok");
    const [after] = await runsOf(C, a.id);
    expect(after!.log.map((l) => l.status)).toEqual(["ok", "ok"]);
    const tasks = await runInTenant(C.orgId, null, (tx) => tx.select().from(followUpTasks).where(eq(followUpTasks.personId, person.id)));
    expect(tasks.filter((t) => t.title === "Welcome to membership")).toHaveLength(1);
    const enrolled = await runInTenant(C.orgId, null, (tx) => tx.select().from(discipleshipParticipants).where(eq(discipleshipParticipants.personId, person.id)));
    expect(enrolled.map((e) => e.pathwayId)).toEqual([pathwayId]);

    const worker = await C.member("followup_team", "Worker W");
    await expect(retryRun(worker, run!.id)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("queues a delayed message, and skips it if the automation is switched off before it's due", async () => {
    const C = await makeChurch("Later");
    const a = await addAutomation(C, "became_member", [{ type: "send_template", templateKey: "welcome", delayHours: 24 }]);
    const person = await createPerson(C.owner, { firstName: "Efe", status: "regular" });
    await updatePerson(C.owner, person.id, { status: "member" });

    const [run] = await runsOf(C, a.id);
    expect(run!.log[0]).toMatchObject({ status: "scheduled" });
    const jobs = await runInTenant(C.orgId, null, (tx) => tx.select().from(scheduledJobs).where(and(eq(scheduledJobs.organizationId, C.orgId), eq(scheduledJobs.kind, "automation_run_step"))));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.runAt.getTime()).toBeGreaterThan(Date.now() + 23 * 3600_000);

    await runInTenant(C.orgId, null, (tx) => tx.update(automations).set({ isEnabled: false }).where(eq(automations.id, a.id)));
    await runDelayedStep(C.orgId, run!.id, 0);
    const [after] = await runsOf(C, a.id);
    expect(after!.log[0]).toMatchObject({ status: "skipped", detail: "The automation was switched off" });
  });
});

describe("automation studio", () => {
  it("offers the ready-made automations once, switched off, except the visitor welcome", async () => {
    const C = await makeChurch("Starters");
    const list = await studio.listAutomations(C.owner);
    await studio.listAutomations(C.owner);
    const again = await studio.listAutomations(C.owner);
    expect(again).toHaveLength(list.length);
    const keys = list.map((a) => a.starterKey).sort();
    expect(keys).toEqual(["absence_leader", "birthday", "new_convert", "thank_prayer", "welcome_visitor"]);
    expect(list.filter((a) => a.isEnabled).map((a) => a.starterKey)).toEqual(["welcome_visitor"]);
  });

  it("saves new automations switched off, checks the plan when switching on, and only admins may manage", async () => {
    const C = await makeChurch("Studio");
    const id = await studio.saveAutomation(C.owner, null, { name: "Tag new members", trigger: "became_member", conditions: {}, steps: [{ type: "add_tag", tag: "member" }] });
    const { automation } = await studio.getAutomation(C.owner, id);
    expect(automation.isEnabled).toBe(false);

    // The free plan allows one switched-on automation, and the visitor welcome is already on.
    await expect(studio.setAutomationEnabled(C.owner, id, true)).rejects.toBeInstanceOf(LimitError);
    const welcome = (await studio.listAutomations(C.owner)).find((a) => a.starterKey === "welcome_visitor")!;
    await studio.setAutomationEnabled(C.owner, welcome.id, false);
    await studio.setAutomationEnabled(C.owner, id, true);
    expect((await studio.getAutomation(C.owner, id)).automation.isEnabled).toBe(true);

    await expect(studio.saveAutomation(C.owner, id, { name: "Bad", trigger: "became_member", conditions: {}, steps: [{ type: "send_template", templateKey: "nope" }] })).rejects.toThrow(
      "That message template no longer exists.",
    );
    const worker = await C.member("followup_team", "Worker X");
    await expect(studio.listAutomations(worker)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(studio.saveAutomation(worker, null, { name: "Sneaky", trigger: "became_member", conditions: {}, steps: [{ type: "add_tag", tag: "x" }] })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });

  it("previews who matches without running anything", async () => {
    const C = await makeChurch("Preview");
    await createPerson(C.owner, { firstName: "Fola", status: "member", tags: ["choir"] });
    await createPerson(C.owner, { firstName: "Gbenga", status: "visitor" });
    const r = await studio.previewConditions(C.owner, { statuses: ["member"], tag: "choir" });
    expect(r.count).toBe(1);
    expect(r.sample.map((s) => s.firstName)).toEqual(["Fola"]);
  });
});
