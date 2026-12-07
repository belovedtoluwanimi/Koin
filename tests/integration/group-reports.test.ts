/** Weekly group reports: leaders report their own groups, visitors reach follow-up, coordinators see who's missing. */
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { WEEKDAYS } from "@/lib/constants";
import { addDays, todayIn } from "@/lib/dates";
import { systemCtx } from "@/server/authz/context";
import { runInTenant } from "@/server/db";
import { attendance, followUps, groupMembers, groups, notifications } from "@/server/db/schema";
import { ForbiddenError } from "@/server/errors";
import { getAttention } from "@/server/services/attention";
import * as gr from "@/server/services/group-reports";
import { createPerson } from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

async function fellowship(C: TestChurch, name: string, leaderId: string, meetingDay: string | null, memberIds: string[] = []) {
  return runInTenant(C.orgId, null, async (tx) => {
    const [g] = await tx.insert(groups).values({ organizationId: C.orgId, name, kind: "house_fellowship", leaderId, meetingDay }).returning();
    if (memberIds.length) await tx.insert(groupMembers).values(memberIds.map((personId) => ({ organizationId: C.orgId, groupId: g!.id, personId })));
    return g!;
  });
}
const dayOf = (date: string) => WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]!;

describe("report timing", () => {
  it("knows the last meeting day and how late a report is", () => {
    expect(gr.expectedMeeting("Wednesday", "2026-12-07")).toBe("2026-12-02"); // a Monday → last Wednesday
    expect(gr.expectedMeeting("monday", "2026-12-07")).toBe("2026-12-07");
    expect(gr.expectedMeeting(null, "2026-12-07")).toBeNull();
    const today = "2026-12-07";
    expect(gr.reportStatus({ report: { met: true }, expected: "2026-12-02", end: today, today })).toBe("reported");
    expect(gr.reportStatus({ report: { met: false }, expected: "2026-12-02", end: today, today })).toBe("did_not_meet");
    expect(gr.reportStatus({ report: null, expected: "2026-12-07", end: today, today })).toBe("due");
    expect(gr.reportStatus({ report: null, expected: "2026-12-05", end: today, today })).toBe("late");
    expect(gr.reportStatus({ report: null, expected: "2026-12-02", end: today, today })).toBe("missing");
    expect(gr.reportStatus({ report: null, expected: "2026-11-25", end: "2026-11-30", today })).toBe("missing");
  });
});

describe("weekly group reports", () => {
  it("a leader reports their own group: attendance is saved and visitors go to follow-up with an owner", async () => {
    const C = await makeChurch("Reports");
    const leader = await C.member("house_fellowship_leader", "Leader L");
    const worker = await C.member("followup_team", "Follower F");
    const coordinator = await C.member("house_fellowship_coordinator", "Coordinator C");
    const a = await createPerson(C.owner, { firstName: "Ama" });
    const b = await createPerson(C.owner, { firstName: "Bayo" });
    const today = todayIn(C.owner.org.timezone);
    const g = await fellowship(C, "Lekki Fellowship", leader.userId, dayOf(today), [a.id, b.id]);

    const r = await gr.submitGroupReport(leader, g.id, {
      meetingDate: today,
      presentIds: [a.id],
      visitors: [{ name: "Chika Obi", phone: "+234 803 812 0001" }],
      prayerPoints: "Jobs for two members",
      offering: "15,000",
      needsAttention: "Bayo's mother is in hospital",
    });
    expect(r.report).toMatchObject({ present: 1, offeringMinor: 1_500_000, prayerPoints: "Jobs for two members" });
    const came = await runInTenant(C.orgId, null, (tx) => tx.select().from(attendance).where(and(eq(attendance.groupId, g.id), eq(attendance.date, today))));
    expect(came.map((x) => x.personId)).toEqual([a.id]);
    const visitorId = r.report.visitors[0]!.personId!;
    const [fu] = await runInTenant(C.orgId, null, (tx) => tx.select().from(followUps).where(eq(followUps.personId, visitorId)));
    expect(fu!.assignedToId).toBe(worker.userId);

    // The coordinator was told about the need.
    const told = await runInTenant(C.orgId, null, (tx) => tx.select().from(notifications).where(and(eq(notifications.userId, coordinator.userId), eq(notifications.type, "group.report"))));
    expect(told.map((n) => n.title)).toContain("Lekki Fellowship needs your attention");

    // Sending again updates the same report and doesn't duplicate the visitor.
    const again = await gr.submitGroupReport(leader, g.id, { meetingDate: today, presentIds: [a.id, b.id] });
    expect(again.report.id).toBe(r.report.id);
    expect(again.report.present).toBe(2);
    expect(again.report.visitors).toHaveLength(1);

    // The form shows what was sent.
    const form = await gr.getReportForm(leader, g.id, today);
    expect(form.present.sort()).toEqual([a.id, b.id].sort());
    expect(form.report?.id).toBe(r.report.id);
  });

  it("leaders can only report for their own groups; dates must be real", async () => {
    const C = await makeChurch("Reports access");
    const mine = await C.member("house_fellowship_leader", "Mine");
    const other = await C.member("house_fellowship_leader", "Other");
    const g = await fellowship(C, "Theirs", other.userId, "Sunday");
    const today = todayIn(C.owner.org.timezone);
    await expect(gr.submitGroupReport(mine, g.id, { meetingDate: today })).rejects.toThrow();
    await expect(gr.submitGroupReport(other, g.id, { meetingDate: addDays(today, 1) })).rejects.toThrow(/future/);
    await expect(gr.submitGroupReport(other, g.id, { meetingDate: today, offering: "lots" })).rejects.toThrow(/offering/);
    const noMeeting = await gr.submitGroupReport(other, g.id, { meetingDate: today, met: false, notes: "Public holiday", presentIds: [] });
    expect(noMeeting.report).toMatchObject({ met: false, present: 0 });
  });

  it("coordinators see who reported and who's missing, and can remind a leader once a day", async () => {
    const C = await makeChurch("Reports coordinator");
    const coordinator = await C.member("house_fellowship_coordinator", "Coord");
    const l1 = await C.member("house_fellowship_leader", "Reporter");
    const l2 = await C.member("house_fellowship_leader", "Forgetter");
    const today = todayIn(C.owner.org.timezone);
    const fourDaysAgo = addDays(today, -4);
    const g1 = await fellowship(C, "Alpha", l1.userId, dayOf(fourDaysAgo));
    const g2 = await fellowship(C, "Bravo", l2.userId, dayOf(fourDaysAgo));
    await gr.submitGroupReport(l1, g1.id, { meetingDate: fourDaysAgo });

    const week = await gr.weeklyReportStatus(coordinator);
    const byName = Object.fromEntries(week.items.map((i) => [i.name, i]));
    expect(byName.Alpha!.status).toBe("reported");
    expect(byName.Bravo!.status).toBe("missing");
    expect(byName.Bravo!.canNudge).toBe(true);
    expect(week.totals).toMatchObject({ groups: 2, reported: 1 });

    // A leader sees only their own group, and can't send reminders.
    expect((await gr.weeklyReportStatus(l2)).items.map((i) => i.name)).toEqual(["Bravo"]);
    await expect(gr.nudgeLeader(l2, g2.id)).rejects.toBeInstanceOf(ForbiddenError);

    expect(await gr.nudgeLeader(coordinator, g2.id)).toBe("Bravo");
    await expect(gr.nudgeLeader(coordinator, g2.id)).rejects.toThrow(/already went today/);

    // Dashboard: the leader owes a report; the coordinator sees one group late.
    expect((await getAttention(l2)).some((a) => a.title === "Send your report for Bravo")).toBe(true);
    expect((await getAttention(coordinator)).find((a) => a.key === "groups.reports.late")?.count).toBe(1);
  });

  it("the day after a meeting, leaders without a report get a reminder", async () => {
    const C = await makeChurch("Reports reminder");
    const leader = await C.member("house_fellowship_leader", "Remind me");
    const yesterday = addDays(todayIn(C.owner.org.timezone), -1);
    const g = await fellowship(C, "Charlie", leader.userId, dayOf(yesterday));
    expect(await gr.sendReportReminders(systemCtx(C.orgId))).toBe(1);
    await gr.submitGroupReport(leader, g.id, { meetingDate: yesterday });
    expect(await gr.sendReportReminders(systemCtx(C.orgId))).toBe(0);
  });

  it("only finance can confirm an offering", async () => {
    const C = await makeChurch("Reports offering");
    const leader = await C.member("house_fellowship_leader", "Giver");
    const finance = await C.member("finance", "Finance");
    const g = await fellowship(C, "Delta", leader.userId, "Sunday");
    const { report } = await gr.submitGroupReport(leader, g.id, { meetingDate: todayIn(C.owner.org.timezone), offering: "5000" });
    await expect(gr.confirmOffering(leader, report.id)).rejects.toBeInstanceOf(ForbiddenError);
    await gr.confirmOffering(finance, report.id);
    const week = await gr.weeklyReportStatus(C.owner);
    expect(week.items[0]!.report!.offeringConfirmedAt).toBeInstanceOf(Date);
  });
});
