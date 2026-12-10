/** Permanently erasing one archived person (an erasure request): owner only, everything linked goes, the audit log keeps entries without the name. */
import { and, eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { runInTenant } from "@/server/db";
import {
  activities,
  attendance,
  auditLogs,
  careCases,
  careNotes,
  files,
  followUpStages,
  followUps,
  groupMembers,
  householdMembers,
  households,
  messages,
  notifications,
  people,
  prayerRequests,
} from "@/server/db/schema";
import { ForbiddenError, ValidationError } from "@/server/errors";
import * as care from "@/server/services/care";
import * as appts from "@/server/services/care-appointments";
import * as groups from "@/server/services/groups";
import { createHousehold } from "@/server/services/households";
import * as membership from "@/server/services/membership";
import * as msg from "@/server/services/messaging";
import { archivePerson, createPerson } from "@/server/services/people";
import { mergePeople } from "@/server/services/people-tools";
import { erasePerson } from "@/server/services/person-erasure";
import { makeChurch, type TestChurch } from "../support/factory";

const PASSWORD = "correct horse battery staple";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
const png = () => new File([PNG], "p.png", { type: "image/png" });

/** A person with something in most corners of KOIN. */
async function richPerson(C: TestChurch, first: string, last: string) {
  const p = await createPerson(C.owner, { firstName: first, lastName: last, phone: "+2348031119999" });
  const photo = (await membership.setPersonPhoto(C.owner, p.id, png()))!;
  const counsellor = await C.member("pastor", `${first} Counsellor`);
  const c = await care.createCase(C.owner, { personId: p.id, title: "Needs support", category: "family", note: "Spoke at length", assignedToId: counsellor.userId });
  await appts.scheduleAppointment(C.owner, c.id, { startsAt: new Date(Date.now() + 48 * 3600_000), counsellorId: counsellor.userId });
  await msg.sendMessage(C.owner, { personId: p.id, channel: "whatsapp", body: "Hello" });
  const g = await groups.saveGroup(C.owner, null, { name: "Home Cell" });
  await groups.addGroupMembers(C.owner, g, [p.id]);
  await createHousehold(C.owner, p.id, { name: `The ${last} Family` });
  await runInTenant(C.orgId, null, async (tx) => {
    const [stage] = await tx.select().from(followUpStages).where(eq(followUpStages.organizationId, C.orgId)).limit(1);
    await tx.insert(followUps).values({ organizationId: C.orgId, personId: p.id, stageId: stage!.id, visitDate: "2026-11-01" });
    await tx.insert(prayerRequests).values({ organizationId: C.orgId, personId: p.id, body: "Pray for my family" });
    await tx.insert(attendance).values({ organizationId: C.orgId, personId: p.id, kind: "service", date: "2026-11-01" });
  });
  return { p, photo, caseId: c.id, counsellor };
}

const countWhere = async (C: TestChurch, ids: string[]) =>
  runInTenant(C.orgId, null, async (tx) => ({
    people: (await tx.select().from(people).where(inArray(people.id, ids))).length,
    messages: (await tx.select().from(messages).where(inArray(messages.personId, ids))).length,
    prayer: (await tx.select().from(prayerRequests).where(inArray(prayerRequests.personId, ids))).length,
    care: (await tx.select().from(careCases).where(inArray(careCases.personId, ids))).length,
    followUps: (await tx.select().from(followUps).where(inArray(followUps.personId, ids))).length,
    attendance: (await tx.select().from(attendance).where(inArray(attendance.personId, ids))).length,
    groups: (await tx.select().from(groupMembers).where(inArray(groupMembers.personId, ids))).length,
    households: (await tx.select().from(householdMembers).where(inArray(householdMembers.personId, ids))).length,
    activities: (await tx.select().from(activities).where(inArray(activities.personId, ids))).length,
  }));

describe("permanently erasing a person", () => {
  it("removes the person, their duplicates and everything linked; the audit log keeps entries without the name", async () => {
    const C = await makeChurch("Erase Church");
    const { p, photo, caseId, counsellor } = await richPerson(C, "Zainab", "Erasable");
    const dupe = await createPerson(C.owner, { firstName: "Zainab", lastName: "Erasable", email: "z@example.test" });
    await mergePeople(C.owner, p.id, dupe.id);
    const keep = await createPerson(C.owner, { firstName: "Kept", lastName: "Person" });

    // Only an archived person can be erased.
    await expect(erasePerson(C.owner, p.id, { confirmName: "Zainab Erasable", password: PASSWORD })).rejects.toThrow(/Archive this person first/);
    await archivePerson(C.owner, p.id);
    // The name and password must both be right.
    await expect(erasePerson(C.owner, p.id, { confirmName: "Someone Else", password: PASSWORD })).rejects.toBeInstanceOf(ValidationError);
    await expect(erasePerson(C.owner, p.id, { confirmName: "Zainab Erasable", password: "wrong" })).rejects.toThrow(/password/);

    const before = await countWhere(C, [p.id]);
    expect(before).toMatchObject({ people: 1, messages: 1, prayer: 1, care: 1, followUps: 1, attendance: 1, groups: 1, households: 1 });

    await erasePerson(C.owner, p.id, { confirmName: "zainab erasable", password: PASSWORD });

    expect(await countWhere(C, [p.id, dupe.id])).toEqual({ people: 0, messages: 0, prayer: 0, care: 0, followUps: 0, attendance: 0, groups: 0, households: 0, activities: 0 });
    await runInTenant(C.orgId, null, async (tx) => {
      expect(await tx.select().from(careNotes).where(eq(careNotes.caseId, caseId))).toEqual([]);
      expect(await tx.select().from(files).where(eq(files.id, photo))).toEqual([]);
      expect(await tx.select().from(households).where(eq(households.organizationId, C.orgId))).toEqual([]);
      // The counsellor's alerts about the case are gone.
      expect(await tx.select().from(notifications).where(and(eq(notifications.organizationId, C.orgId), eq(notifications.userId, counsellor.userId!)))).toEqual([]);
      // The audit log keeps every entry, but none names them.
      const log = await tx.select().from(auditLogs).where(eq(auditLogs.organizationId, C.orgId));
      expect(log.some((e) => e.action === "person.deleted")).toBe(true);
      expect(log.filter((e) => JSON.stringify(e).includes("Erasable"))).toEqual([]);
      const erased = log.find((e) => e.action === "person.erased")!;
      expect(erased.summary).toMatch(/^Permanently erased a person \(archived on .+\)$/);
      // Someone else is untouched.
      expect((await tx.select().from(people).where(eq(people.id, keep.id))).length).toBe(1);
    });
  });

  it("is for the owner only, and leaves other churches alone", async () => {
    const C = await makeChurch("Erase Owner");
    const D = await makeChurch("Erase Other");
    const { p } = await richPerson(C, "Owner", "Only");
    const theirs = await richPerson(D, "Owner", "Only");
    await archivePerson(C.owner, p.id);
    await archivePerson(D.owner, theirs.p.id);

    const pastor = await C.member("pastor", "Not Owner");
    await expect(erasePerson(pastor, p.id, { confirmName: "Owner Only", password: PASSWORD })).rejects.toBeInstanceOf(ForbiddenError);
    // Another church's owner can't reach this church's person.
    await expect(erasePerson(D.owner, p.id, { confirmName: "Owner Only", password: PASSWORD })).rejects.toThrow(/couldn't find/);

    await erasePerson(C.owner, p.id, { confirmName: "Owner Only", password: PASSWORD });
    expect((await countWhere(C, [p.id])).people).toBe(0);
    expect(await countWhere(D, [theirs.p.id])).toMatchObject({ people: 1, messages: 1, prayer: 1, care: 1, followUps: 1, attendance: 1, groups: 1, households: 1 });
    await runInTenant(D.orgId, null, async (tx) => {
      expect((await tx.select().from(auditLogs).where(eq(auditLogs.organizationId, D.orgId))).some((e) => e.summary.includes("Owner Only"))).toBe(true);
    });
  });
});
