/** Public forms: a phone number or email is not proof of identity. Plus follow-up and team permission rules. */
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { systemCtx } from "@/server/authz/context";
import { runInTenant } from "@/server/db";
import { memberChangeRequests, messages, notifications, people, prayerRequests, subscriptions } from "@/server/db/schema";
import { ForbiddenError } from "@/server/errors";
import * as admin from "@/server/services/admin";
import * as ev from "@/server/services/events";
import * as fu from "@/server/services/followup";
import { reviewChangeRequest } from "@/server/services/member-changes";
import { createPerson } from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

let C: TestChurch;
beforeAll(async () => {
  C = await makeChurch("Public Forms");
  await runInTenant(C.orgId, null, (tx) => tx.update(subscriptions).set({ planCode: "growth" }).where(eq(subscriptions.organizationId, C.orgId)));
});

const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 16);
const personRow = (id: string) => runInTenant(C.orgId, null, async (tx) => (await tx.select().from(people).where(eq(people.id, id)))[0]!);
const pendingChanges = (personId: string) =>
  runInTenant(C.orgId, null, (tx) => tx.select().from(memberChangeRequests).where(and(eq(memberChangeRequests.personId, personId), eq(memberChangeRequests.status, "pending"))));
const register = (eventId: string, who: { firstName: string; phone?: string; email?: string; whatsappOptIn?: boolean }) =>
  runInTenant(C.orgId, null, (tx) => ev.registerPublic(systemCtx(C.orgId), eventId, { lastName: "", phone: "", email: "", guests: 0, whatsappOptIn: false, ...who }, tx));

describe("public event registration", () => {
  it("shows the ticket only to someone the form created; people on file get it on their own contact", async () => {
    const id = await ev.saveEvent(C.owner, null, { title: "Harvest Night", startsAt: tomorrow(), isPublic: true, registrationOpen: true });

    const fresh = await register(id, { firstName: "Brand", phone: "+2348034440001" });
    expect(fresh).toMatchObject({ isNew: true, already: false, showTicket: true });

    const known = await createPerson(C.owner, { firstName: "Known", lastName: "Member", phone: "+2348034440002", email: "known@example.test" });
    const first = await register(id, { firstName: "Someone", phone: "+2348034440002", email: "other@example.test", whatsappOptIn: true });
    expect(first).toMatchObject({ personId: known.id, isNew: false, already: false, showTicket: false });
    const again = await register(id, { firstName: "Someone", phone: "+2348034440002" });
    expect(again).toMatchObject({ personId: known.id, already: true, showTicket: false });

    // Each time, the ticket link went to the person's own phone (recorded even though WhatsApp isn't connected here).
    const sent = await runInTenant(C.orgId, null, (tx) => tx.select().from(messages).where(eq(messages.personId, known.id)));
    expect(sent.filter((m) => m.body.includes(`/ticket/${first.ticketCode}`))).toHaveLength(2);

    // Nothing on their record changed; the different email and the WhatsApp opt-in wait for the team.
    const p = await personRow(known.id);
    expect(p).toMatchObject({ email: "known@example.test", whatsappOptIn: false });
    const [req] = await pendingChanges(known.id);
    expect(req!.changes).toEqual(
      expect.arrayContaining([
        { field: "email", from: "known@example.test", to: "other@example.test" },
        { field: "whatsappOptIn", from: "No", to: "Yes" },
      ]),
    );
    expect(req!.note).toMatch(/event registration form/);
  });
});

describe("connect card and check-in matches", () => {
  it("never changes a matched person: new details are queued for review, and the team is told", async () => {
    const p = await createPerson(C.owner, { firstName: "Grace", lastName: "Okafor", phone: "+2348034440101" });
    const res = await fu.createVisitor(systemCtx(C.orgId), {
      firstName: "Grace",
      phone: "+2348034440101",
      email: "grace.new@example.test",
      source: "public_form",
      address: "12 New Road",
      city: "Enugu",
      dateOfBirth: "1990-04-02",
      maritalStatus: "married",
      whatsappOptIn: true,
    });
    expect(res).toMatchObject({ personId: p.id, matched: true });
    const after = await personRow(p.id);
    expect(after).toMatchObject({ email: null, address: null, city: null, dateOfBirth: null, maritalStatus: null, whatsappOptIn: false });

    const [req] = await pendingChanges(p.id);
    expect(req!.changes.map((c) => c.field).sort()).toEqual(["address", "city", "dateOfBirth", "email", "maritalStatus", "whatsappOptIn"]);
    expect(req!.note).toMatch(/connect card/);
    const told = await runInTenant(C.orgId, null, (tx) =>
      tx.select().from(notifications).where(and(eq(notifications.userId, C.owner.userId), eq(notifications.type, "member.change"))),
    );
    expect(told.length).toBeGreaterThan(0);

    // The same card again doesn't queue a duplicate. The visit itself is still recorded.
    const again = await fu.createVisitor(systemCtx(C.orgId), { firstName: "Grace", phone: "+2348034440101", email: "grace.new@example.test", source: "public_form", address: "12 New Road", city: "Enugu", dateOfBirth: "1990-04-02", maritalStatus: "married", whatsappOptIn: true });
    expect(again.existing).toBe(true);
    expect(await pendingChanges(p.id)).toHaveLength(1);

    // Approving applies them.
    await reviewChangeRequest(C.owner, req!.id, true);
    expect(await personRow(p.id)).toMatchObject({ email: "grace.new@example.test", address: "12 New Road", city: "Enugu", dateOfBirth: "1990-04-02", maritalStatus: "married", whatsappOptIn: true });
  });

  it("staff adding a visitor they already have still fills in blanks", async () => {
    const p = await createPerson(C.owner, { firstName: "Staff", lastName: "Match", phone: "+2348034440102" });
    await fu.createVisitor(C.owner, { firstName: "Staff", phone: "+2348034440102", city: "Abuja" });
    expect((await personRow(p.id)).city).toBe("Abuja");
    expect(await pendingChanges(p.id)).toHaveLength(0);
  });

  it("a prayer on a connect card that matched someone on file isn't linked to them", async () => {
    const p = await createPerson(C.owner, { firstName: "Linked", lastName: "Not", phone: "+2348034440201" });
    const prayer = (who: string) => ({ body: `Please pray for ${who}`, visibility: "team" as const, submitterName: who, submitterContact: "+2348034440201" });
    await runInTenant(C.orgId, null, (tx) => fu.recordConnectCard(systemCtx(C.orgId), { firstName: "Claims", phone: "+2348034440201", source: "public_form" }, prayer("Claims To Be"), tx));
    const fresh = await runInTenant(C.orgId, null, (tx) =>
      fu.recordConnectCard(systemCtx(C.orgId), { firstName: "Fresh", phone: "+2348034440202", source: "public_form" }, prayer("Fresh Face"), tx),
    );
    const rows = await runInTenant(C.orgId, null, (tx) => tx.select().from(prayerRequests).where(eq(prayerRequests.organizationId, C.orgId)));
    const claimed = rows.find((r) => r.submitterName === "Claims To Be")!;
    expect(claimed).toMatchObject({ personId: null, submitterContact: "+2348034440201" });
    expect(rows.find((r) => r.submitterName === "Fresh Face")!.personId).toBe(fresh.personId);
    expect(fresh.personId).not.toBe(p.id);
  });
});

describe("follow-up permissions", () => {
  it("only the assignee or someone who assigns can move a journey or reschedule a task; others see only their own tasks", async () => {
    const a = await C.member("followup_team", "Worker A");
    const b = await C.member("followup_team", "Worker B");
    const leader = await C.member("followup_leader", "Leader L");
    const v = await fu.createVisitor(C.owner, { firstName: "Assigned", phone: "+2348034440301", assignedToId: a.userId });
    const stages = await fu.listStages(C.owner);
    await expect(fu.moveStage(b, v.followUpId, stages[1]!.id)).rejects.toBeInstanceOf(ForbiddenError);
    await fu.moveStage(a, v.followUpId, stages[1]!.id);
    await fu.moveStage(leader, v.followUpId, stages[0]!.id);

    const task = await fu.createTask(C.owner, { personId: v.personId, title: "Call", dueAt: new Date(Date.now() + 3600_000), assignedToId: a.userId });
    const later = new Date(Date.now() + 2 * 86400_000);
    await expect(fu.rescheduleTask(b, task.id, later)).rejects.toBeInstanceOf(ForbiddenError);
    await fu.rescheduleTask(a, task.id, later);
    await fu.rescheduleTask(leader, task.id, later);

    expect((await fu.listTasks(b, "all")).some((t) => t.id === task.id)).toBe(false);
    expect((await fu.listTasks(a, "all")).some((t) => t.id === task.id)).toBe(true);
    expect((await fu.listTasks(leader, "all")).some((t) => t.id === task.id)).toBe(true);
  });

  it("choosing who follows up a new visitor needs followup.assign", async () => {
    const roleId = await admin.saveRole(C.owner, null, { name: "Greeter", permissions: ["people.view", "followup.view", "followup.create"] });
    const greeter = await C.member(roleId, "Greeter G");
    const pray = await C.member("prayer_team", "Not Follow-up");
    const v = await fu.createVisitor(greeter, { firstName: "Chosen", phone: "+2348034440401", assignedToId: pray.userId });
    expect((await fu.getFollowUpForPerson(C.owner, v.personId)).followUp?.assignedToId).not.toBe(pray.userId);
    const w = await fu.createVisitor(C.owner, { firstName: "Chosen2", phone: "+2348034440402", assignedToId: pray.userId });
    expect((await fu.getFollowUpForPerson(C.owner, w.personId)).followUp?.assignedToId).toBe(pray.userId);
  });
});

describe("team member reactivation", () => {
  it("bringing back a removed member needs the right to grant their role", async () => {
    const roleId = await admin.saveRole(C.owner, null, { name: "Team Admin", permissions: ["users.manage", "people.view"] });
    const ta = await C.member(roleId, "Team Admin");
    const pastor = await C.member("pastor", "Pastor P");
    const m = (await admin.listTeam(C.owner)).members.find((x) => x.userId === pastor.userId)!;
    await admin.setMemberStatus(ta, m.membershipId, "removed");
    await expect(admin.setMemberStatus(ta, m.membershipId, "active")).rejects.toThrow(/can't grant/);
    await admin.setMemberStatus(C.owner, m.membershipId, "active");
  });
});
