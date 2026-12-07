/** End-to-end service workflows: follow-up, care privacy, prayer privacy, discipleship, messaging. */
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { systemCtx } from "@/server/authz/context";
import { runInTenant } from "@/server/db";
import { followUpTasks, messages, notifications } from "@/server/db/schema";
import { ForbiddenError } from "@/server/errors";
import { listActivities } from "@/server/services/activity";
import { getAttention } from "@/server/services/attention";
import * as care from "@/server/services/care";
import * as disc from "@/server/services/discipleship";
import * as fu from "@/server/services/followup";
import * as msg from "@/server/services/messaging";
import * as peopleSvc from "@/server/services/people";
import * as prayer from "@/server/services/prayer";
import { reportsOverview, resolvePeriod } from "@/server/services/reports";
import { searchAll } from "@/server/services/search";
import { makeChurch, type TestChurch } from "../support/factory";

let C: TestChurch;
beforeAll(async () => {
  C = await makeChurch("Workflow");
});

describe("follow-up engine", () => {
  it("a public connect card creates a visitor, assigns an officer, queues a welcome, creates a task and notifies", async () => {
    const officer = await C.member("followup_leader", "Officer One");
    const res = await fu.createVisitor(systemCtx(C.orgId), {
      firstName: "Sarah",
      lastName: "Johnson",
      phone: "+234 803 555 0101",
      source: "public_form",
      wantsContact: true,
    });
    expect(res.existing).toBe(false);
    const { followUp, tasks } = await fu.getFollowUpForPerson(C.owner, res.personId);
    expect(followUp?.assignedToId).toBe(officer.userId);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]!.assignedToId).toBe(officer.userId);

    // WhatsApp isn't connected → the welcome is recorded honestly as not sent.
    const sent = await runInTenant(C.orgId, null, (tx) => tx.select().from(messages).where(eq(messages.personId, res.personId)));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.status).toBe("not_sent");
    expect(sent[0]!.statusReason).toMatch(/WhatsApp isn't connected/);

    const notes = await runInTenant(C.orgId, null, (tx) =>
      tx.select().from(notifications).where(and(eq(notifications.userId, officer.userId), eq(notifications.type, "followup.assigned"))),
    );
    expect(notes.length).toBeGreaterThan(0);

    // Officer contacts Sarah, advances the journey and schedules the next touchpoint.
    await fu.completeTask(officer, tasks[0]!.id, { outcome: "Lovely chat", advance: true, nextInDays: 7 });
    const after = await fu.getFollowUpForPerson(C.owner, res.personId);
    const stageName = after.stages.find((s) => s.id === after.followUp!.stageId)!.name;
    expect(stageName).toBe("Contact required");
    expect(after.tasks.filter((t) => t.status === "pending")).toHaveLength(1);

    const timeline = await listActivities(C.owner, { personId: res.personId, permissions: C.owner.permissions });
    expect(timeline.map((t) => t.summary)).toEqual(expect.arrayContaining(["First visit", "Follow-up completed — Welcome call"]));
  });

  it("repeat visitors are matched instead of duplicated", async () => {
    const a = await fu.createVisitor(C.owner, { firstName: "Tunde", email: "tunde@example.test" });
    const b = await fu.createVisitor(C.owner, { firstName: "Tunde", email: "TUNDE@example.test" });
    expect(b.personId).toBe(a.personId);
    expect(b.existing).toBe(true);
  });

  it("overdue tasks notify once, and reassignment works", async () => {
    const officer = await C.member("followup_leader", "Officer Two");
    const p = await peopleSvc.createPerson(C.owner, { firstName: "Late", lastName: "Task" });
    const t = await fu.createTask(C.owner, { personId: p.id, title: "Call", dueAt: new Date(Date.now() - 3600_000), assignedToId: officer.userId });
    const n1 = await fu.processOverdueTasks(systemCtx(C.orgId));
    expect(n1).toBeGreaterThanOrEqual(1);
    const n2 = await fu.processOverdueTasks(systemCtx(C.orgId));
    expect(n2).toBe(0);
    const attention = await getAttention(C.owner);
    expect(attention.find((a) => a.key === "followup.overdue")).toBeTruthy();

    const other = await C.member("followup_leader", "Officer Three");
    // A plain officer can't complete someone else's task…
    const revoked = { ...other, can: (k: string) => k !== "followup.assign" && other.can(k as never), require: (k: string) => { if (k === "followup.assign") throw new ForbiddenError(); } } as typeof other;
    await expect(fu.completeTask(revoked, t.id, {})).rejects.toBeInstanceOf(ForbiddenError);
    await fu.reassignTask(C.owner, t.id, other.userId);
    const [row] = await runInTenant(C.orgId, null, (tx) => tx.select().from(followUpTasks).where(eq(followUpTasks.id, t.id)));
    expect(row!.assignedToId).toBe(other.userId);
    expect(row!.overdueNotifiedAt).toBeNull();
  });
});

describe("care & private pastoral notes", () => {
  it("private notes never reach a user without care.private_notes — not in detail, search, or timelines", async () => {
    const careUser = await C.member("care_team", "Carer");
    const p = await peopleSvc.createPerson(C.owner, { firstName: "Grace", lastName: "Okafor" });
    const c = await care.createCase(C.owner, {
      personId: p.id,
      title: "Family support",
      category: "family",
      priority: "high",
      assignedToId: careUser.userId,
      note: "CONFIDENTIAL-MARRIAGE-DETAIL",
      notePrivate: true,
    });
    await care.addCareNote(C.owner, c.id, "Shared update: meal train organised", false);

    const asCarer = await care.getCase(careUser, c.id);
    expect(asCarer.canPrivate).toBe(false);
    expect(asCarer.notes.map((n) => n.body)).toEqual(["Shared update: meal train organised"]);
    expect(asCarer.hiddenPrivateNotes).toBe(1);
    expect(JSON.stringify(asCarer)).not.toContain("CONFIDENTIAL");

    await expect(care.addCareNote(careUser, c.id, "x", true)).rejects.toBeInstanceOf(ForbiddenError);
    expect(JSON.stringify(await searchAll(careUser, "CONFIDENTIAL"))).not.toContain("CONFIDENTIAL");

    const asPastor = await care.getCase(C.owner, c.id);
    expect(asPastor.notes.some((n) => n.body === "CONFIDENTIAL-MARRIAGE-DETAIL")).toBe(true);

    // Lifecycle: escalate → resolve → reopen
    const pastor = await C.member("pastor", "Pastor David");
    await care.escalateCase(C.owner, c.id, pastor.userId, "Needs senior pastor");
    expect((await care.listCases(pastor, { status: "active" })).some((x) => x.id === c.id)).toBe(true);
    await care.resolveCase(careUser, c.id, "Family reconciled");
    expect((await care.getCase(C.owner, c.id)).case.status).toBe("resolved");
    await care.reopenCase(C.owner, c.id);
    expect((await care.getCase(C.owner, c.id)).case.status).toBe("reopened");

    // A follow-up officer's timeline view of Grace doesn't reveal the care case at all.
    const officer = await C.member("followup_leader", "Nosy");
    const tl = await listActivities(officer, { personId: p.id, permissions: officer.permissions });
    expect(tl.some((t) => t.type.startsWith("care"))).toBe(false);
  });
});

describe("prayer privacy", () => {
  it("enforces private / team / community / anonymous visibility and hides anonymous identities", async () => {
    const team = await C.member("prayer_team", "Intercessor");
    const nobody = await C.member("group_leader", "Unrelated Leader");
    const person = await peopleSvc.createPerson(C.owner, { firstName: "Hidden", lastName: "Identity" });
    const priv = await prayer.createPrayer(C.owner, { body: "PRIVATE request", visibility: "private", personId: person.id });
    const teamR = await prayer.createPrayer(C.owner, { body: "TEAM request", visibility: "team", personId: person.id });
    const comm = await prayer.createPrayer(C.owner, { body: "COMMUNITY request", visibility: "community" });
    const anon = await prayer.createPrayer(C.owner, { body: "ANON request", visibility: "anonymous", personId: person.id, submitterName: "Hidden Identity" });

    const teamSees = (await prayer.listPrayer(team, "all")).map((r) => r.id);
    expect(teamSees).toEqual(expect.arrayContaining([teamR.id, comm.id, anon.id]));
    expect(teamSees).not.toContain(priv.id);
    const anonAsTeam = await prayer.getPrayer(team, anon.id);
    expect(anonAsTeam.personId).toBeNull();
    expect(anonAsTeam.submitterName).toBeNull();
    const anonRow = (await prayer.listPrayer(team, "all")).find((r) => r.id === anon.id)!;
    expect(JSON.stringify(anonRow)).not.toContain("Hidden");

    const nobodySees = (await prayer.listPrayer(nobody, "all")).map((r) => r.id);
    expect(nobodySees).toEqual([comm.id]);
    expect((await searchAll(nobody, "request")).map((r) => r.id)).toEqual([comm.id]);

    // Assigning a private request to the team member reveals only that request to them.
    await prayer.assignPrayer(C.owner, priv.id, [team.userId]);
    expect((await prayer.listPrayer(team, "mine")).map((r) => r.id)).toEqual([priv.id]);
    await prayer.markPrayed(team, priv.id);
    await prayer.markPrayed(team, priv.id); // once per day
    const r = await prayer.getPrayer(C.owner, priv.id);
    expect(r.prayedCount).toBe(1);
    expect(r.status).toBe("praying");
    await prayer.setPrayerStatus(team, priv.id, "follow_up");
    await prayer.markAnswered(team, priv.id, "Healed!");
    expect((await prayer.getPrayer(C.owner, priv.id)).status).toBe("answered");
    // Non-assigned team members can't steward requests
    await expect(prayer.markAnswered(team, teamR.id, "")).rejects.toBeInstanceOf(ForbiddenError);
    const stats = await reportsOverview(C.owner, await resolvePeriod(C.owner, {}));
    expect(stats.prayer!.answeredInPeriod).toBeGreaterThanOrEqual(1);
  });
});

describe("discipleship", () => {
  it("enrols a participant, records progress, and completes the pathway", async () => {
    const [pathway] = await disc.listPathways(C.owner);
    const detail = await disc.getPathway(C.owner, pathway!.id);
    expect(detail.steps).toHaveLength(6);
    const p = await peopleSvc.createPerson(C.owner, { firstName: "New", lastName: "Believer", faithDecisionAt: new Date().toISOString().slice(0, 10) });
    expect((await getAttention(C.owner)).some((a) => a.key === "discipleship.ready")).toBe(true);
    const part = await disc.enrolParticipant(C.owner, pathway!.id, p.id, C.owner.userId);
    await expect(disc.enrolParticipant(C.owner, pathway!.id, p.id)).rejects.toThrow(/already/);
    let last;
    for (const s of detail.steps) last = await disc.toggleStep(C.owner, part.id, s.id, true);
    expect(last!.finished).toBe(true);
    const after = await disc.getPathway(C.owner, pathway!.id);
    expect(after.participants.find((x) => x.id === part.id)!.status).toBe("completed");
    await disc.toggleStep(C.owner, part.id, detail.steps[0]!.id, false);
    expect((await disc.getPathway(C.owner, pathway!.id)).participants.find((x) => x.id === part.id)!.status).toBe("active");
  });
});

describe("messaging", () => {
  it("validates recipients, renders templates and never fakes delivery", async () => {
    const p = await peopleSvc.createPerson(C.owner, { firstName: "Ngozi", phone: "+2348031112222" });
    const noPhone = await peopleSvc.createPerson(C.owner, { firstName: "NoPhone" });
    await expect(msg.sendMessage(C.owner, { personId: noPhone.id, channel: "whatsapp", body: "Hi" })).rejects.toThrow(/doesn't have a phone/);
    const m = await msg.sendMessage(C.owner, { personId: p.id, channel: "whatsapp", body: "Hi {{first_name}}, welcome to {{church_name}}" });
    expect(m.body).toMatch(/^Hi Ngozi, welcome to Workflow/);
    expect(m.status).toBe("not_sent");
    await expect(msg.retryMessage(C.owner, m.id)).rejects.toThrow(/isn't connected/);
    const prayerOnly = await C.member("prayer_team");
    await expect(msg.sendMessage(prayerOnly, { personId: p.id, channel: "whatsapp", body: "x" })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("import / export", () => {
  it("previews CSV with validation and duplicate detection, then imports and audits", async () => {
    await peopleSvc.createPerson(C.owner, { firstName: "Existing", email: "dupe@example.test" });
    const csv = [
      "first_name,last_name,email,phone,status,tags",
      'Ada,Obi,ada@example.test,+2348030001111,member,"choir;youth"',
      "Bad,Email,not-an-email,,member,",
      ",NoFirst,nofirst@example.test,,member,",
      "Dupe,Person,dupe@example.test,,member,",
      "Ada,Again,ada@example.test,,member,",
      'Eve,"=HYPERLINK(""x"")",eve@example.test,abc,member,',
    ].join("\n");
    const preview = await peopleSvc.previewImport(C.owner, csv);
    expect(preview.valid).toBe(1);
    expect(preview.duplicates).toBe(1);
    expect(preview.rows.find((r) => r.data.firstName === "Bad")!.errors.join()).toMatch(/email/);
    expect(preview.rows.find((r) => r.data.lastName === "Again")!.errors.join()).toMatch(/Duplicate of line 2/);
    expect(preview.rows.find((r) => r.data.firstName === "Eve")!.errors.join()).toMatch(/phone/);
    const res = await peopleSvc.commitImport(C.owner, csv);
    expect(res.imported).toBe(1);
    const p = await peopleSvc.createPerson(C.owner, { firstName: "=cmd|' /C calc'!A0" });
    const out = await peopleSvc.exportPeopleCsv(C.owner);
    expect(out).toContain("'=cmd");
    void p;
  });
});
