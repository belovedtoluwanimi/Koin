/** People power tools: filters, bulk changes, restore, duplicates and merge. */
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { runInTenant } from "@/server/db";
import { activities, attendance, auditLogs, donations, funds, groupMembers, groups, people } from "@/server/db/schema";
import { ForbiddenError, ValidationError } from "@/server/errors";
import { archivePerson, createPerson, listPeople } from "@/server/services/people";
import * as tools from "@/server/services/people-tools";
import { makeChurch, type TestChurch } from "../support/factory";

async function group(C: TestChurch, name: string, personIds: string[] = []) {
  return runInTenant(C.orgId, null, async (tx) => {
    const [g] = await tx.insert(groups).values({ organizationId: C.orgId, name, kind: "small_group" }).returning();
    if (personIds.length) await tx.insert(groupMembers).values(personIds.map((personId) => ({ organizationId: C.orgId, groupId: g!.id, personId })));
    return g!;
  });
}
const row = async (C: TestChurch, id: string) => (await runInTenant(C.orgId, null, (tx) => tx.select().from(people).where(eq(people.id, id))))[0]!;

describe("people filters", () => {
  it("filter by group, ministry, age band, gender and first-visit dates", async () => {
    const C = await makeChurch("Filters");
    const ada = await createPerson(C.owner, { firstName: "Ada", gender: "female", dateOfBirth: "2018-05-01", ministries: ["Choir"], firstVisitAt: "2026-03-10" });
    await createPerson(C.owner, { firstName: "Ben", gender: "male", dateOfBirth: "1960-01-01", firstVisitAt: "2025-01-10" });
    await createPerson(C.owner, { firstName: "Cy" });
    const g = await group(C, "Choir group", [ada.id]);
    const names = async (f: Parameters<typeof listPeople>[1]) => (await listPeople(C.owner, f)).rows.map((r) => r.firstName);

    expect(await names({ group: g.id })).toEqual(["Ada"]);
    expect(await names({ group: "none" })).toEqual(["Ben", "Cy"]);
    expect(await names({ ministry: "Choir" })).toEqual(["Ada"]);
    expect(await names({ age: "child" })).toEqual(["Ada"]);
    expect(await names({ age: "senior" })).toEqual(["Ben"]);
    expect(await names({ age: "unknown" })).toEqual(["Cy"]);
    expect(await names({ gender: "male" })).toEqual(["Ben"]);
    expect(await names({ gender: "unknown" })).toEqual(["Cy"]);
    expect(await names({ dateField: "first_visit", from: "2026-01-01", to: "2026-12-31" })).toEqual(["Ada"]);
  });
});

describe("bulk changes", () => {
  it("tags, changes status, assigns a leader and adds to a group; audited once", async () => {
    const C = await makeChurch("Bulk");
    const a = await createPerson(C.owner, { firstName: "Amaka", tags: ["choir"] });
    const b = await createPerson(C.owner, { firstName: "Bisi" });
    const ids = [a.id, b.id];

    expect(await tools.bulkUpdatePeople(C.owner, { ids }, { type: "add_tag", tag: "Ushers" })).toBe(2);
    expect(await tools.bulkUpdatePeople(C.owner, { ids }, { type: "add_tag", tag: "ushers" })).toBe(2);
    expect((await row(C, a.id)).tags).toEqual(["choir", "ushers"]);
    expect((await row(C, b.id)).tags).toEqual(["ushers"]);
    await tools.bulkUpdatePeople(C.owner, { ids }, { type: "remove_tag", tag: "choir" });
    expect((await row(C, a.id)).tags).toEqual(["ushers"]);

    await tools.bulkUpdatePeople(C.owner, { filter: { tag: "ushers" } }, { type: "status", status: "member" });
    expect((await row(C, b.id)).status).toBe("member");
    await tools.bulkUpdatePeople(C.owner, { ids }, { type: "leader", userId: C.owner.userId! });
    expect((await row(C, a.id)).assignedLeaderId).toBe(C.owner.userId);

    const g = await group(C, "Ushers");
    expect(await tools.bulkUpdatePeople(C.owner, { ids }, { type: "group", groupId: g.id })).toBe(2);
    const members = await runInTenant(C.orgId, null, (tx) => tx.select().from(groupMembers).where(eq(groupMembers.groupId, g.id)));
    expect(members).toHaveLength(2);

    const logs = await runInTenant(C.orgId, null, (tx) => tx.select().from(auditLogs).where(eq(auditLogs.organizationId, C.orgId)));
    expect(logs.filter((l) => l.action === "people.bulk_updated")).toHaveLength(6);
  });

  it("refuses more than 500 people, and needs the right permission", async () => {
    const C = await makeChurch("BulkLimit");
    await runInTenant(C.orgId, null, (tx) => tx.insert(people).values(Array.from({ length: 501 }, (_, i) => ({ organizationId: C.orgId, firstName: `P${i}` }))));
    await expect(tools.bulkUpdatePeople(C.owner, { filter: {} }, { type: "add_tag", tag: "x" })).rejects.toBeInstanceOf(ValidationError);
    const worker = await C.member("followup_team", "No Edit");
    const [one] = (await listPeople(C.owner, { pageSize: 1 })).rows;
    await expect(tools.bulkUpdatePeople(worker, { ids: [one!.id] }, { type: "archive" })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("restore", () => {
  it("brings an archived person back, but not a merged record", async () => {
    const C = await makeChurch("Restore");
    const p = await createPerson(C.owner, { firstName: "Gone" });
    await archivePerson(C.owner, p.id);
    expect((await listPeople(C.owner, { archived: true })).rows.map((r) => r.firstName)).toEqual(["Gone"]);
    await tools.restorePerson(C.owner, p.id);
    expect((await row(C, p.id)).deletedAt).toBeNull();
    expect((await listPeople(C.owner, {})).rows.map((r) => r.id)).toContain(p.id);
  });
});

describe("duplicates and merge", () => {
  it("finds the same person by email, phone (any format) or full name", async () => {
    const C = await makeChurch("Dupes");
    const p = await createPerson(C.owner, { firstName: "Chidi", lastName: "Okafor", phone: "+234 803 555 0101", email: "chidi@example.com" });
    const found = (input: Parameters<typeof tools.duplicatesFor>[1]) => tools.duplicatesFor(C.owner, input).then((r) => r.map((d) => d.reason));
    expect(await found({ firstName: "X", phone: "0803 555 0101" })).toEqual(["Same phone number"]);
    expect(await found({ firstName: "X", email: "CHIDI@example.com" })).toEqual(["Same email"]);
    expect(await found({ firstName: "chidi", lastName: "okafor" })).toEqual(["Same name"]);
    expect(await found({ firstName: "Someone", lastName: "Else" })).toEqual([]);
    expect(await tools.possibleDuplicatesOf(C.owner, p.id)).toEqual([]);
  });

  it("moves everything to the kept record, fills blanks, keeps consent safe, and archives the other", async () => {
    const C = await makeChurch("Merge");
    const keep = await createPerson(C.owner, { firstName: "Ngozi", lastName: "Eze", email: "ngozi@example.com", tags: ["choir"], status: "regular", firstVisitAt: "2026-05-01" });
    const dupe = await createPerson(C.owner, { firstName: "Ngozi", lastName: "Eze", phone: "+2348035550202", whatsappOptIn: true, tags: ["ushers"], status: "member", firstVisitAt: "2026-02-01" });
    const g = await group(C, "Both", [keep.id, dupe.id]);
    await runInTenant(C.orgId, null, async (tx) => {
      await tx.insert(attendance).values([
        { organizationId: C.orgId, personId: keep.id, kind: "group", groupId: g.id, date: "2026-06-01" },
        { organizationId: C.orgId, personId: dupe.id, kind: "group", groupId: g.id, date: "2026-06-01" },
        { organizationId: C.orgId, personId: dupe.id, kind: "group", groupId: g.id, date: "2026-06-08" },
      ]);
      // Giving records from before giving left KOIN still follow the person.
      const [f] = await tx.insert(funds).values({ organizationId: C.orgId, name: "Tithe" }).returning();
      await tx.insert(donations).values({ organizationId: C.orgId, personId: dupe.id, fundId: f!.id, amountMinor: 500000, receivedAt: "2026-06-01" });
    });
    expect((await tools.possibleDuplicatesOf(C.owner, keep.id)).map((d) => d.id)).toEqual([dupe.id]);

    const preview = await tools.mergePreview(C.owner, keep.id, dupe.id);
    expect(preview.other.holds).toMatchObject({ attendance: 2, groups: 1 });

    await tools.mergePeople(C.owner, keep.id, dupe.id);
    const k = await row(C, keep.id);
    expect(k).toMatchObject({ email: "ngozi@example.com", phone: "+2348035550202", whatsappOptIn: true, status: "member", firstVisitAt: "2026-02-01" });
    expect(k.tags.sort()).toEqual(["choir", "ushers"]);
    const d = await row(C, dupe.id);
    expect(d.deletedAt).not.toBeNull();
    expect(d.mergedIntoId).toBe(keep.id);

    await runInTenant(C.orgId, null, async (tx) => {
      expect((await tx.select().from(attendance).where(eq(attendance.personId, keep.id))).map((a) => a.date).sort()).toEqual(["2026-06-01", "2026-06-08"]);
      expect(await tx.select().from(groupMembers).where(eq(groupMembers.personId, keep.id))).toHaveLength(1);
      expect(await tx.select().from(donations).where(eq(donations.personId, keep.id))).toHaveLength(1);
      expect((await tx.select().from(activities).where(eq(activities.personId, keep.id))).some((a) => a.type === "person.merged")).toBe(true);
    });
    await expect(tools.restorePerson(C.owner, dupe.id)).rejects.toThrow(/merged into another/);
    expect(await tools.mergedTarget(C.owner, dupe.id)).toBe(keep.id);
  });
});
