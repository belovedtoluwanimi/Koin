/** Counselling appointments on care cases: booking, clashes, who can see them, outcomes and reminders. */
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { runInTenant } from "@/server/db";
import { careAppointments, notifications } from "@/server/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import * as care from "@/server/services/care";
import * as appts from "@/server/services/care-appointments";
import { createPerson } from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

const inHours = (h: number) => new Date(Date.now() + h * 3600_000);
const notes = (C: TestChurch, userId: string) =>
  runInTenant(C.orgId, null, (tx) => tx.select().from(notifications).where(and(eq(notifications.organizationId, C.orgId), eq(notifications.userId, userId), eq(notifications.type, "care.appointment"))));

async function setup(name: string) {
  const C = await makeChurch(name);
  const person = await createPerson(C.owner, { firstName: "Grace", lastName: "Seeker" });
  const carer = await C.member("care_team", "Carer One");
  const counsellor = await C.member("pastor", "Counsellor Two");
  const other = await C.member("care_team", "Carer Other");
  const c = await care.createCase(C.owner, { personId: person.id, title: "Grieving", category: "grief", assignedToId: carer.userId });
  return { C, person, carer, counsellor, other, caseId: c.id };
}

describe("care appointments", () => {
  it("books with a counsellor who can see care, refuses clashes, tells the counsellor, and moves", async () => {
    const { C, carer, counsellor, caseId } = await setup("Appt Book");
    const volunteer = await C.member("followup_team", "Volunteer V");
    expect((await appts.careTeam(C.owner)).map((m) => m.name)).not.toContain("Volunteer V");
    await expect(appts.scheduleAppointment(C.owner, caseId, { startsAt: inHours(48), counsellorId: volunteer.userId })).rejects.toBeInstanceOf(ValidationError);

    const id = await appts.scheduleAppointment(C.owner, caseId, { startsAt: inHours(48), durationMinutes: 60, mode: "in_person", location: "Office", counsellorId: counsellor.userId });
    // 30 minutes in overlaps; straight after doesn't.
    await expect(appts.scheduleAppointment(C.owner, caseId, { startsAt: inHours(48.5), counsellorId: counsellor.userId })).rejects.toThrow(/already has an appointment/);
    const after = await appts.scheduleAppointment(C.owner, caseId, { startsAt: inHours(49), counsellorId: counsellor.userId, mode: "phone" });
    const [n] = await notes(C, counsellor.userId);
    expect(n!.title).toMatch(/^Care appointment booked: Grace Seeker, /);
    expect(n!.href).toBe(`/care/${caseId}#appointment-${id}`);

    // The carer can book too (care.edit), on a case they can see.
    await appts.updateAppointment(carer, id, { startsAt: inHours(50), durationMinutes: 90, mode: "video", location: "https://meet.example/x", counsellorId: counsellor.userId });
    const { upcoming } = await appts.caseAppointments(C.owner, caseId);
    expect(upcoming.map((a) => a.id)).toEqual([after, id]);
    expect(upcoming[1]).toMatchObject({ durationMinutes: 90, mode: "video" });
    expect((await notes(C, counsellor.userId)).map((x) => x.title).some((t) => t.startsWith("Care appointment moved"))).toBe(true);
    await expect(appts.scheduleAppointment(C.owner, caseId, { startsAt: new Date("nope"), counsellorId: counsellor.userId })).rejects.toThrow();
  });

  it("is private to the care team: others can't see it, and the counsellor can see the case", async () => {
    const { C, other, caseId } = await setup("Appt Private");
    const counsellor = await C.member("care_team", "Care Counsellor");
    // A care team member sees only their own cases…
    await expect(care.getCase(counsellor, caseId)).rejects.toBeInstanceOf(NotFoundError);
    await appts.scheduleAppointment(C.owner, caseId, { startsAt: inHours(30), counsellorId: counsellor.userId });
    // …until they're booked to counsel on it.
    expect((await care.getCase(counsellor, caseId)).case.id).toBe(caseId);
    expect((await appts.listAppointments(counsellor, { mine: true })).map((a) => a.caseId)).toEqual([caseId]);
    // Someone else on the care team doesn't see it.
    await expect(appts.caseAppointments(other, caseId)).rejects.toBeInstanceOf(NotFoundError);
    expect(await appts.listAppointments(other)).toEqual([]);
    const fu = await C.member("followup_team", "Follow Up");
    await expect(appts.listAppointments(fu)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("records what happened only once it has started, and undo puts it back", async () => {
    const { C, counsellor, caseId } = await setup("Appt Outcome");
    const soon = await appts.scheduleAppointment(C.owner, caseId, { startsAt: inHours(5), counsellorId: counsellor.userId });
    await expect(appts.setAppointmentStatus(C.owner, soon, "done")).rejects.toThrow(/hasn't happened yet/);
    await appts.setAppointmentStatus(C.owner, soon, "cancelled");
    // A cancelled slot is free again.
    await appts.scheduleAppointment(C.owner, caseId, { startsAt: inHours(5), counsellorId: counsellor.userId });

    const past = await runInTenant(C.orgId, null, async (tx) => {
      const [r] = await tx.insert(careAppointments).values({ organizationId: C.orgId, caseId, counsellorId: counsellor.userId, startsAt: inHours(-3) }).returning();
      return r!.id;
    });
    expect((await appts.listAppointments(C.owner)).map((a) => a.id)).toContain(past);
    await appts.setAppointmentStatus(C.owner, past, "done");
    expect((await appts.listAppointments(C.owner)).map((a) => a.id)).not.toContain(past);
    expect((await appts.caseAppointments(C.owner, caseId)).past.find((a) => a.id === past)!.status).toBe("done");
    await appts.setAppointmentStatus(C.owner, past, "scheduled");
    await expect(appts.updateAppointment(C.owner, past, { startsAt: inHours(1), counsellorId: counsellor.userId })).resolves.toBe(caseId);

    await care.resolveCase(C.owner, caseId, "Doing well");
    await expect(appts.scheduleAppointment(C.owner, caseId, { startsAt: inHours(60), counsellorId: counsellor.userId })).rejects.toThrow(/resolved/);
  });

  it("reminds the counsellor and the carer once in the day before, and again if moved", async () => {
    const { C, carer, counsellor, caseId } = await setup("Appt Remind");
    const id = await appts.scheduleAppointment(C.owner, caseId, { startsAt: inHours(20), counsellorId: counsellor.userId, location: "Hall" });
    await appts.scheduleAppointment(C.owner, caseId, { startsAt: inHours(40), counsellorId: counsellor.userId });
    expect(await appts.sendAppointmentReminders(C.owner)).toBe(2);
    expect(await appts.sendAppointmentReminders(C.owner)).toBe(0);
    const [r] = (await notes(C, carer.userId)).filter((x) => x.title.includes(" at "));
    expect(r!.title).toMatch(/^Care appointment with Grace Seeker (today|tomorrow) at /);
    expect(r!.body).toBe("In person · Hall");

    await appts.updateAppointment(C.owner, id, { startsAt: inHours(22), counsellorId: counsellor.userId });
    expect(await appts.sendAppointmentReminders(C.owner)).toBe(2);
  });

  it("needs care.assign to bring a new counsellor onto the case", async () => {
    const { C, carer, counsellor, other, caseId } = await setup("Appt Widen");
    // The carer (care.edit, no care.assign) can't name someone else and so show them the case…
    await expect(appts.scheduleAppointment(carer, caseId, { startsAt: inHours(30), counsellorId: other.userId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(care.getCase(other, caseId)).rejects.toBeInstanceOf(NotFoundError);
    // …but can book themselves (the assignee).
    const id = await appts.scheduleAppointment(carer, caseId, { startsAt: inHours(30), counsellorId: carer.userId });
    // Nor switch their own appointment over to someone else.
    await expect(appts.updateAppointment(carer, id, { startsAt: inHours(30), counsellorId: other.userId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(care.getCase(other, caseId)).rejects.toBeInstanceOf(NotFoundError);
    // Someone who can assign care can.
    await appts.scheduleAppointment(C.owner, caseId, { startsAt: inHours(40), counsellorId: counsellor.userId });
    await appts.updateAppointment(C.owner, id, { startsAt: inHours(30), counsellorId: other.userId });
    expect((await care.getCase(other, caseId)).case.id).toBe(caseId);
  });
});
