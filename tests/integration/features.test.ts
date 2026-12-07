/** Attendance, celebrations, households, events and giving: service workflows, permissions and tenant isolation. */
import { and, eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { addDays, lastWeekday } from "@/lib/dates";
import { systemCtx } from "@/server/authz/context";
import { runInTenant } from "@/server/db";
import { activities, attendance, auditLogs, donations, eventRegistrations, followUps, notifications, people } from "@/server/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import * as att from "@/server/services/attendance";
import { listAbsentPeople, scanAbsences } from "@/server/services/absence";
import { getAttention } from "@/server/services/attention";
import { churchCalendar } from "@/server/services/calendar";
import * as cel from "@/server/services/celebrations";
import * as ev from "@/server/services/events";
import * as giving from "@/server/services/giving";
import { addGroupMembers, saveGroup } from "@/server/services/groups";
import * as hh from "@/server/services/households";
import { createPerson, listPeople } from "@/server/services/people";
import { dashboardKpis } from "@/server/services/reports";
import { makeChurch, type TestChurch } from "../support/factory";

let A: TestChurch;
let B: TestChurch;
let today: string;
beforeAll(async () => {
  [A, B] = await Promise.all([makeChurch("Feature A"), makeChurch("Feature B")]);
  today = (await runInTenant(A.orgId, null, (tx) => churchCalendar(tx, A.orgId))).today;
});

/** A local datetime string `days` from now, for event forms. */
const local = (days: number, time = "10:00") => `${addDays(today, days)}T${time}`;

describe("Sunday attendance", () => {
  it("new churches get a default Sunday service; occurrences are unique per service and date", async () => {
    const services = await att.listServices(A.owner);
    expect(services.map((s) => s.name)).toContain("Sunday Service");
    const sunday = lastWeekday(today);
    const o1 = await att.openOccurrence(A.owner, services[0]!.id, sunday);
    const o2 = await att.openOccurrence(A.owner, services[0]!.id, sunday);
    expect(o2).toBe(o1);
  });

  it("roll-call marks people present once, records a headcount, and 'mark group present' adds the whole group", async () => {
    const svc = (await att.listServices(A.owner))[0]!;
    const occ = await att.openOccurrence(A.owner, svc.id, addDays(lastWeekday(today), -7));
    const ada = await createPerson(A.owner, { firstName: "Ada", lastName: "Roll", status: "member" });
    await att.setPresence(A.owner, occ, ada.id, true);
    await att.setPresence(A.owner, occ, ada.id, true);
    const rows = await runInTenant(A.orgId, null, (tx) => tx.select().from(attendance).where(eq(attendance.occurrenceId, occ)));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.kind).toBe("service");

    const g1 = await createPerson(A.owner, { firstName: "Grp", lastName: "One", status: "member" });
    const g2 = await createPerson(A.owner, { firstName: "Grp", lastName: "Two", status: "member" });
    const group = await saveGroup(A.owner, null, { name: "Choir" });
    await addGroupMembers(A.owner, group, [g1.id, g2.id, ada.id]);
    const res = await att.markGroupPresent(A.owner, occ, group);
    expect(res).toMatchObject({ group: "Choir", added: 2, members: 3 });

    expect(await att.saveHeadcount(A.owner, occ, { men: 40, women: 55, children: 20, firstTimers: 4 })).toBe(115);
    await expect(att.saveHeadcount(A.owner, occ, { men: 1, women: 0, children: 0, firstTimers: 5 })).rejects.toThrow();

    const detail = await att.getOccurrence(A.owner, occ);
    expect(detail.men).toBe(40);

    // Unmarking removes the attendance row and the timeline entry.
    await att.setPresence(A.owner, occ, ada.id, false);
    const after = await runInTenant(A.orgId, null, (tx) => tx.select().from(attendance).where(and(eq(attendance.occurrenceId, occ), eq(attendance.personId, ada.id))));
    expect(after).toHaveLength(0);
  });

  it("people absent the last 3 Sundays surface in attention and the absentee list", async () => {
    const C = await makeChurch("Absence");
    const svc = (await att.listServices(C.owner))[0]!;
    const regular = await createPerson(C.owner, { firstName: "Missing", lastName: "Regular", status: "member" });
    const faithful = await createPerson(C.owner, { firstName: "Always", lastName: "Here", status: "member" });
    const last = lastWeekday(addDays(today, -1));
    for (let w = 0; w < 6; w++) {
      const occ = await att.openOccurrence(C.owner, svc.id, addDays(last, -7 * w));
      await att.setPresence(C.owner, occ, faithful.id, true);
      if (w >= 3) await att.setPresence(C.owner, occ, regular.id, true);
    }
    const res = await listAbsentPeople(C.owner);
    expect(res.weeks).toBe(3);
    expect(res.people.map((p) => p.id)).toEqual([regular.id]);
    // The daily check turns them into a review, which is what the dashboard shows.
    await scanAbsences(systemCtx(C.orgId));
    const attention = await getAttention(C.owner);
    expect(attention.find((a) => a.key === "people.absent")?.people.map((p) => p.id)).toEqual([regular.id]);

    const kpis = await dashboardKpis(C.owner);
    expect(kpis.attendance?.weeks.length).toBe(13);
  });

  it("requires attendance permissions", async () => {
    const prayer = await A.member("prayer_team");
    await expect(att.listServices(prayer)).rejects.toBeInstanceOf(ForbiddenError);
    const leader = await A.member("followup_leader");
    expect((await att.listServices(leader)).length).toBeGreaterThan(0);
  });
});

describe("birthdays & anniversaries", () => {
  it("lists this week's celebrations with a WhatsApp link and notifies the pastoral team once a day", async () => {
    const C = await makeChurch("Celebrate");
    const pastor = await C.member("pastor");
    const md = today.slice(5);
    const bday = await createPerson(C.owner, { firstName: "Chioma", lastName: "Eze", phone: "0803 555 0199", dateOfBirth: `1990-${md}` });
    await createPerson(C.owner, { firstName: "Emeka", lastName: "Obi", weddingAnniversary: `2010-${addDays(today, 3).slice(5)}`, maritalStatus: "married" });
    await createPerson(C.owner, { firstName: "Not", lastName: "Soon", dateOfBirth: `1990-${addDays(today, 20).slice(5)}` });

    const list = await cel.celebrationsThisWeek(C.owner);
    expect(list.map((c) => c.name).sort()).toEqual(["Chioma Eze", "Emeka Obi"]);
    const chioma = list.find((c) => c.personId === bday.id)!;
    expect(chioma).toMatchObject({ kind: "birthday", isToday: true, years: Number(today.slice(0, 4)) - 1990 });
    expect(chioma.whatsapp).toMatch(/^https:\/\/wa\.me\/234803/);
    expect(list.find((c) => c.kind === "anniversary")?.years).toBe(Number(addDays(today, 3).slice(0, 4)) - 2010);

    expect(await cel.notifyTodaysCelebrations(systemCtx(C.orgId))).toBe(1);
    expect(await cel.notifyTodaysCelebrations(systemCtx(C.orgId))).toBe(0);
    const notes = await runInTenant(C.orgId, null, (tx) => tx.select().from(notifications).where(eq(notifications.type, "celebrations.today")));
    expect(notes.map((n) => n.userId).sort()).toEqual([C.owner.userId, pastor.userId].sort());
  });
});

describe("households", () => {
  it("creates a household, adds members with roles, shows the name in the directory and dissolves when empty", async () => {
    const dad = await createPerson(A.owner, { firstName: "Tunde", lastName: "Bakare" });
    const mum = await createPerson(A.owner, { firstName: "Funke", lastName: "Bakare" });
    const kid = await createPerson(A.owner, { firstName: "Tobi", lastName: "Bakare" });
    const id = await hh.createHousehold(A.owner, dad.id, { name: "The Bakare Family" });
    await hh.addHouseholdMembers(A.owner, id, [mum.id], "spouse");
    await hh.addHouseholdMembers(A.owner, id, [kid.id], "child");
    const h = await hh.getHouseholdForPerson(A.owner, kid.id);
    expect(h?.name).toBe("The Bakare Family");
    expect(Object.fromEntries(h!.members.map((m) => [m.personId, m.role]))).toEqual({ [dad.id]: "head", [mum.id]: "spouse", [kid.id]: "child" });

    // One household per person.
    const other = await createPerson(A.owner, { firstName: "Other", lastName: "Home" });
    const otherId = await hh.createHousehold(A.owner, other.id, { name: "Other Home" });
    await expect(hh.addHouseholdMembers(A.owner, otherId, [kid.id])).rejects.toBeInstanceOf(ValidationError);

    const list = await listPeople(A.owner, { q: "Bakare" });
    expect(list.rows.every((r) => r.householdName === "The Bakare Family")).toBe(true);

    for (const p of [dad, mum, kid]) await hh.removeHouseholdMember(A.owner, id, p.id);
    expect(await hh.getHouseholdForPerson(A.owner, dad.id)).toBeNull();
  });

  it("cannot add another church's person", async () => {
    const mine = await createPerson(A.owner, { firstName: "Mine", lastName: "Only" });
    const theirs = await createPerson(B.owner, { firstName: "Theirs", lastName: "Only" });
    const id = await hh.createHousehold(A.owner, mine.id, { name: "Mine" });
    await expect(hh.addHouseholdMembers(A.owner, id, [theirs.id])).rejects.toThrow();
    await expect(hh.getHouseholdForPerson(B.owner, mine.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("events", () => {
  it("public registration finds or creates the person, starts follow-up, and enforces capacity", async () => {
    const id = await ev.saveEvent(A.owner, null, { title: "Couples Dinner", startsAt: local(10, "18:00"), capacity: "3", isPublic: true, registrationOpen: true });
    const pub = systemCtx(A.orgId);
    expect((await ev.listPublicEvents(pub)).map((e) => e.id)).toContain(id);

    const r1 = await runInTenant(A.orgId, null, (tx) => ev.registerPublic(pub, id, { firstName: "Ngozi", lastName: "Adeyemi", phone: "08031112222", email: "", guests: 1 }, tx));
    expect(r1).toMatchObject({ isNew: true, already: false });
    const fu = await runInTenant(A.orgId, null, (tx) => tx.select().from(followUps).where(eq(followUps.personId, r1.personId)));
    expect(fu).toHaveLength(1);

    // Same phone again → recognised, not duplicated.
    const r2 = await runInTenant(A.orgId, null, (tx) => ev.registerPublic(pub, id, { firstName: "Ngozi", lastName: "A", phone: "0803 111 2222", email: "", guests: 0 }, tx));
    expect(r2).toMatchObject({ personId: r1.personId, already: true });

    // 2 of 3 places taken; a party of 2 doesn't fit and no visitor is created.
    const before = await runInTenant(A.orgId, null, (tx) => tx.select({ n: sql<number>`count(*)::int` }).from(people));
    await expect(
      runInTenant(A.orgId, null, (tx) => ev.registerPublic(pub, id, { firstName: "Late", lastName: "Comer", phone: "", email: "late@example.test", guests: 1 }, tx)),
    ).rejects.toBeInstanceOf(ValidationError);
    const afterCount = await runInTenant(A.orgId, null, (tx) => tx.select({ n: sql<number>`count(*)::int` }).from(people));
    expect(afterCount[0]!.n).toBe(before[0]!.n);

    const ok = await runInTenant(A.orgId, null, (tx) => ev.registerPublic(pub, id, { firstName: "Solo", lastName: "Guest", phone: "", email: "solo@example.test", guests: 0 }, tx));
    expect(ok.isNew).toBe(true);
    const detail = await ev.getEvent(A.owner, id);
    expect(detail.stats).toMatchObject({ registered: 2, places: 3 });
  });

  it("marking a registration attended writes event attendance; undoing removes it", async () => {
    const id = await ev.saveEvent(A.owner, null, { title: "Leaders Retreat", startsAt: local(-2) });
    const p = await createPerson(A.owner, { firstName: "Bola", lastName: "Ade" });
    expect(await ev.addRegistrations(A.owner, id, [p.id])).toBe(1);
    const reg = (await ev.getEvent(A.owner, id)).registrations[0]!;
    await ev.setRegistrationStatus(A.owner, reg.id, "attended");
    const rows = await runInTenant(A.orgId, null, (tx) => tx.select().from(attendance).where(eq(attendance.eventId, id)));
    expect(rows).toMatchObject([{ personId: p.id, kind: "event" }]);
    await ev.setRegistrationStatus(A.owner, reg.id, "registered");
    expect(await runInTenant(A.orgId, null, (tx) => tx.select().from(attendance).where(eq(attendance.eventId, id)))).toHaveLength(0);
  });

  it("private events and closed registration reject public sign-ups; staff permissions are enforced", async () => {
    const priv = await ev.saveEvent(A.owner, null, { title: "Staff Planning", startsAt: local(5) });
    const pub = systemCtx(A.orgId);
    expect(await ev.getPublicEvent(pub, priv)).toBeNull();
    await expect(runInTenant(A.orgId, null, (tx) => ev.registerPublic(pub, priv, { firstName: "X", lastName: "", phone: "", email: "x@example.test", guests: 0 }, tx))).rejects.toBeInstanceOf(
      NotFoundError,
    );
    const prayer = await A.member("prayer_team");
    await expect(ev.listEvents(prayer)).rejects.toBeInstanceOf(ForbiddenError);
    const leader = await A.member("followup_leader");
    expect((await ev.listEvents(leader)).length).toBeGreaterThan(0);
    await expect(ev.saveEvent(leader, null, { title: "Nope event", startsAt: local(3) })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("giving", () => {
  it("records gifts and offering batches, totals by fund, and stays out of the activity timeline", async () => {
    const funds = await giving.listFunds(A.owner);
    expect(funds.map((f) => f.name)).toEqual(["Tithe", "Offering", "Building", "Welfare", "Missions"]);
    const giver = await createPerson(A.owner, { firstName: "Kemi", lastName: "Giver" });
    const actsBefore = await runInTenant(A.orgId, null, (tx) => tx.select().from(activities).where(eq(activities.personId, giver.id)));

    await giving.recordDonation(A.owner, { personId: giver.id, fundId: funds[0]!.id, amount: "25,000", method: "transfer", receivedAt: today });
    const batch = await giving.recordOfferingBatch(A.owner, { receivedAt: today, method: "cash", amounts: { [funds[1]!.id]: "120000.50", [funds[2]!.id]: "" } });
    expect(batch).toMatchObject({ funds: 1, total: 12_000_050 });

    const summary = await giving.givingSummary(A.owner);
    expect(summary.byFund.find((f) => f.fundName === "Tithe")?.total).toBe(2_500_000);
    const mine = await giving.personGiving(A.owner, giver.id);
    expect(mine.recent).toHaveLength(1);

    const actsAfter = await runInTenant(A.orgId, null, (tx) => tx.select().from(activities).where(eq(activities.personId, giver.id)));
    expect(actsAfter).toHaveLength(actsBefore.length);

    const csv = await giving.exportDonationsCsv(A.owner, {});
    expect(csv.split("\n")[0]).toMatch(/date/i);
    expect(csv).toContain("25000.00");
    const logged = await runInTenant(A.orgId, null, (tx) => tx.select().from(auditLogs).where(eq(auditLogs.action, "giving.exported")));
    expect(logged.length).toBeGreaterThan(0);

    await expect(giving.recordDonation(A.owner, { fundId: funds[0]!.id, amount: "0", receivedAt: today })).rejects.toThrow();
  });

  it("only owners and finance can see or record giving", async () => {
    const funds = await giving.listFunds(A.owner);
    const finance = await A.member("finance");
    expect((await giving.listDonations(finance)).total).toBeGreaterThan(0);
    await giving.recordDonation(finance, { fundId: funds[0]!.id, amount: 5000, receivedAt: today });
    for (const role of ["pastor", "followup_leader", "care_team", "prayer_team", "group_leader"] as const) {
      const m = await A.member(role);
      expect(m.can("giving.view")).toBe(false);
      await expect(giving.listDonations(m)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(giving.recordDonation(m, { fundId: funds[0]!.id, amount: 1, receivedAt: today })).rejects.toBeInstanceOf(ForbiddenError);
      const kpis = await dashboardKpis(m);
      expect(kpis.giving).toBeUndefined();
    }
  });
});

describe("tenant isolation for the new modules", () => {
  it("Church B can't read or write Church A's attendance, events, households or giving", async () => {
    const aSvc = (await att.listServices(A.owner))[0]!;
    const aOcc = await att.openOccurrence(A.owner, aSvc.id, addDays(lastWeekday(today), -14));
    const aEvent = await ev.saveEvent(A.owner, null, { title: "A only event", startsAt: local(4), isPublic: true });
    const aPerson = await createPerson(A.owner, { firstName: "Private", lastName: "Person" });
    const aFund = (await giving.listFunds(A.owner))[0]!;

    await expect(att.getOccurrence(B.owner, aOcc)).rejects.toBeInstanceOf(NotFoundError);
    await expect(att.setPresence(B.owner, aOcc, aPerson.id, true)).rejects.toBeInstanceOf(NotFoundError);
    await expect(att.openOccurrence(B.owner, aSvc.id, today)).rejects.toBeInstanceOf(NotFoundError);
    await expect(ev.getEvent(B.owner, aEvent)).rejects.toBeInstanceOf(NotFoundError);
    expect(await ev.getPublicEvent(systemCtx(B.orgId), aEvent)).toBeNull();
    await expect(ev.addRegistrations(B.owner, aEvent, [aPerson.id])).rejects.toBeInstanceOf(NotFoundError);
    await expect(giving.recordDonation(B.owner, { fundId: aFund.id, amount: 100, receivedAt: today })).rejects.toThrow();
    expect((await giving.listFunds(B.owner)).some((f) => f.id === aFund.id)).toBe(false);

    // Raw reads in B's scope see none of A's rows, even without a WHERE clause.
    const leaked = await runInTenant(B.orgId, null, async (tx) => ({
      donations: (await tx.select().from(donations)).filter((d) => d.organizationId === A.orgId).length,
      registrations: (await tx.select().from(eventRegistrations)).filter((r) => r.organizationId === A.orgId).length,
      attendance: (await tx.select().from(attendance)).filter((r) => r.organizationId === A.orgId).length,
    }));
    expect(leaked).toEqual({ donations: 0, registrations: 0, attendance: 0 });
  });
});
