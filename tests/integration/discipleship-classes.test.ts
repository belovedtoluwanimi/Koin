/** Discipleship classes: schedule, edit, delete, attendance, recording a step for those present, and reminders. */
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { runInTenant } from "@/server/db";
import { attendance, discipleshipSessions, notifications } from "@/server/db/schema";
import { ForbiddenError, ValidationError } from "@/server/errors";
import { enrolParticipant, getPathway, savePathway } from "@/server/services/discipleship";
import * as classes from "@/server/services/discipleship-classes";
import { createPerson } from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

async function setup(name: string) {
  const C = await makeChurch(name);
  const pathwayId = await savePathway(C.owner, null, { name: "Foundations", steps: [{ title: "Salvation" }, { title: "Prayer" }] });
  const { steps } = await getPathway(C.owner, pathwayId);
  const ada = await createPerson(C.owner, { firstName: "Ada", lastName: "Class" });
  const ben = await createPerson(C.owner, { firstName: "Ben", lastName: "Class" });
  const outsider = await createPerson(C.owner, { firstName: "Out", lastName: "Sider" });
  const mentor = await C.member("pastor", "Mentor Person");
  const pa = await enrolParticipant(C.owner, pathwayId, ada.id, mentor.userId);
  await enrolParticipant(C.owner, pathwayId, ben.id);
  return { C, pathwayId, steps, ada, ben, outsider, mentor, pa };
}
const inHours = (h: number) => new Date(Date.now() + h * 3600_000);
const notes = (C: TestChurch, userId: string) =>
  runInTenant(C.orgId, null, (tx) => tx.select().from(notifications).where(and(eq(notifications.organizationId, C.orgId), eq(notifications.userId, userId), eq(notifications.type, "discipleship.reminder"))));

describe("discipleship classes", () => {
  it("schedules a class linked to a step, edits it, and refuses a step from another pathway", async () => {
    const { C, pathwayId, steps } = await setup("Classes Edit");
    const id = await classes.scheduleClass(C.owner, pathwayId, { title: "Week 1", startsAt: inHours(48), location: "Room 2", stepId: steps[1]!.id });
    const other = await savePathway(C.owner, null, { name: "Other", steps: [{ title: "Elsewhere" }] });
    const otherStep = (await getPathway(C.owner, other)).steps[0]!;
    await expect(classes.updateClass(C.owner, id, { title: "Week 1", startsAt: inHours(48), stepId: otherStep.id })).rejects.toBeInstanceOf(ValidationError);
    await expect(classes.scheduleClass(C.owner, pathwayId, { title: "", startsAt: inHours(1) })).rejects.toThrow();

    await classes.updateClass(C.owner, id, { title: "Week 1: Prayer", startsAt: inHours(72), location: "", stepId: steps[1]!.id });
    const c = await classes.getClass(C.owner, id);
    expect(c.session).toMatchObject({ title: "Week 1: Prayer", location: null });
    expect(c.step?.title).toBe("Prayer");
    expect((await classes.pathwayClasses(C.owner, pathwayId)).upcoming.map((s) => s.title)).toEqual(["Week 1: Prayer"]);
  });

  it("marks attendance as class attendance, only for people on the pathway, and records the step for those present", async () => {
    const { C, pathwayId, steps, ada, ben, outsider, pa } = await setup("Classes Roll");
    const id = await classes.scheduleClass(C.owner, pathwayId, { title: "Prayer class", startsAt: inHours(-8), stepId: steps[1]!.id });
    expect(await classes.setClassPresence(C.owner, id, ada.id, true)).toBe(1);
    expect(await classes.setClassPresence(C.owner, id, ada.id, true)).toBe(1);
    await expect(classes.setClassPresence(C.owner, id, outsider.id, true)).rejects.toBeInstanceOf(ValidationError);
    const viewer = await C.member("followup_team", "Follow-Up Volunteer");
    await expect(classes.setClassPresence(viewer, id, ben.id, true)).rejects.toBeInstanceOf(ForbiddenError);

    const [row] = await runInTenant(C.orgId, null, (tx) => tx.select().from(attendance).where(eq(attendance.sessionId, id)));
    expect(row).toMatchObject({ personId: ada.id, kind: "class" });

    expect(await classes.completeStepForPresent(C.owner, id)).toEqual({ done: 1, step: "Prayer" });
    const { roster } = await classes.getClass(C.owner, id);
    expect(roster.find((r) => r.personId === ada.id)).toMatchObject({ present: true, stepDone: true, participantId: pa.id });
    expect(roster.find((r) => r.personId === ben.id)).toMatchObject({ present: false, stepDone: false });
    expect(await classes.completeStepForPresent(C.owner, id)).toEqual({ done: 0, step: "Prayer" });
    expect((await classes.pathwayClasses(C.owner, pathwayId)).past[0]).toMatchObject({ title: "Prayer class", present: 1 });

    await classes.setClassPresence(C.owner, id, ada.id, false);
    expect((await classes.getClass(C.owner, id)).roster.every((r) => !r.present)).toBe(true);
  });

  it("deleting a class removes its attendance but keeps recorded steps", async () => {
    const { C, pathwayId, steps, ada } = await setup("Classes Delete");
    const id = await classes.scheduleClass(C.owner, pathwayId, { title: "Gone", startsAt: inHours(-1), stepId: steps[0]!.id });
    await classes.setClassPresence(C.owner, id, ada.id, true);
    await classes.completeStepForPresent(C.owner, id);
    expect(await classes.deleteClass(C.owner, id)).toBe(pathwayId);
    expect(await runInTenant(C.orgId, null, (tx) => tx.select().from(attendance).where(eq(attendance.personId, ada.id)))).toEqual([]);
    const { participants } = await getPathway(C.owner, pathwayId);
    expect(participants.find((p) => p.personId === ada.id)!.completedSteps).toContain(steps[0]!.id);
  });

  it("reminds the leader and active participants' mentors once, the day before, and again if the time moves", async () => {
    const { C, pathwayId, mentor } = await setup("Classes Remind");
    const leader = await C.member("pastor", "Class Leader");
    const soon = await classes.scheduleClass(C.owner, pathwayId, { title: "Soon class", startsAt: inHours(20), leaderId: leader.userId, location: "Hall" });
    await classes.scheduleClass(C.owner, pathwayId, { title: "Later class", startsAt: inHours(60), leaderId: leader.userId });
    await classes.scheduleClass(C.owner, pathwayId, { title: "Past class", startsAt: inHours(-3), leaderId: leader.userId });

    expect(await classes.sendClassReminders(C.owner)).toBe(2);
    expect(await classes.sendClassReminders(C.owner)).toBe(0);
    const [l] = await notes(C, leader.userId);
    expect(l!.title).toMatch(/^Soon class is (today|tomorrow) at /);
    expect(l!.href).toBe(`/discipleship/${pathwayId}/classes/${soon}`);
    expect(await notes(C, mentor.userId)).toHaveLength(1);

    // Moved to another time inside the next day: a fresh reminder.
    await classes.updateClass(C.owner, soon, { title: "Soon class", startsAt: inHours(22), leaderId: leader.userId });
    const [s] = await runInTenant(C.orgId, null, (tx) => tx.select().from(discipleshipSessions).where(eq(discipleshipSessions.id, soon)));
    expect(s!.reminderSentAt).toBeNull();
    expect(await classes.sendClassReminders(C.owner)).toBe(2);
  });

  it("keeps step resource links to http(s)", async () => {
    const C = await makeChurch("Pathway Links");
    for (const bad of ["javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "JAVASCRIPT://%0aalert(1)"])
      await expect(savePathway(C.owner, null, { name: "Bad", steps: [{ title: "One", resourceUrl: bad }] })).rejects.toThrow();
    const id = await savePathway(C.owner, null, { name: "Good", steps: [{ title: "One", resourceUrl: "example.com/notes" }, { title: "Two", resourceUrl: "http://example.org" }, { title: "Three", resourceUrl: "" }] });
    expect((await getPathway(C.owner, id)).steps.map((s) => s.resourceUrl)).toEqual(["https://example.com/notes", "http://example.org", null]);
  });
});
