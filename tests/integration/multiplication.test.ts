/** Cell multiplication: which groups are ready to become two, the proposed split, and starting the new group. */
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { runInTenant } from "@/server/db";
import { groupMembers, groupReports, groups as groupsTable } from "@/server/db/schema";
import { ForbiddenError } from "@/server/errors";
import * as groups from "@/server/services/groups";
import { multiplyGroup, multiplySuggestions, proposeSplit } from "@/server/services/multiplication";
import { createPerson } from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

const today = new Date().toISOString().slice(0, 10);

async function fellowship(C: TestChurch, name: string, attendance: number[], opts: { assistantId?: string; areas?: (string | null)[] } = {}) {
  const id = await groups.saveGroup(C.owner, null, { name, kind: "house_fellowship", assistantLeaderId: opts.assistantId ?? null });
  const ids: string[] = [];
  for (const [i, city] of (opts.areas ?? []).entries()) {
    const p = await createPerson(C.owner, { firstName: `${name.split(" ")[0]}${i}`, lastName: "Member", city: city ?? "" });
    ids.push(p.id);
  }
  if (ids.length) await groups.addGroupMembers(C.owner, id, ids);
  // Newest first: attendance[0] was last week.
  await runInTenant(C.orgId, null, (tx) =>
    tx.insert(groupReports).values(attendance.map((present, i) => ({ organizationId: C.orgId, groupId: id, meetingDate: addDays(today, -7 * (i + 1)), present }))),
  );
  return { id, memberIds: ids };
}

describe("proposeSplit", () => {
  it("keeps the biggest area and moves neighbours together, about half", () => {
    const m = (n: number, city: string | null) => Array.from({ length: n }, (_, i) => ({ personId: `${city}-${i}`, name: `${city} ${i}`, city }));
    const plan = proposeSplit([...m(6, "Ikeja"), ...m(4, "Yaba"), ...m(2, "Surulere"), ...m(1, null)]);
    expect(plan.area).toBe("Yaba & Surulere");
    expect(plan.members.filter((x) => x.goes).map((x) => x.area)).toEqual(["Surulere", "Surulere", "Yaba", "Yaba", "Yaba", "Yaba"]);
    // One area (or none): nobody is pre-chosen.
    expect(proposeSplit(m(8, "Ikeja"))).toMatchObject({ area: null });
    expect(proposeSplit(m(8, "Ikeja")).members.every((x) => !x.goes)).toBe(true);
  });
});

describe("cell multiplication", () => {
  it("suggests big and growing groups, and starts the new group with the chosen members", async () => {
    const C = await makeChurch("Multiply");
    const assistant = await C.member("group_leader", "Tunde Assistant");
    const big = await fellowship(C, "Ikeja Fellowship", [14, 13, 12, 13, 12, 11], { assistantId: assistant.userId, areas: ["Ikeja", "Ikeja", "Ikeja", "Ojodu", "Ojodu", null] });
    const close = await fellowship(C, "Yaba Fellowship", [11, 10, 10, 9]);
    await fellowship(C, "Shrinking Fellowship", [9, 10, 11, 12]); // average 10.5 but falling
    await fellowship(C, "New Fellowship", [20, 20]); // too few meetings to tell

    const list = await multiplySuggestions(C.owner);
    expect(list.map((s) => [s.name, s.stage])).toEqual([
      ["Ikeja Fellowship", "ready"],
      ["Yaba Fellowship", "soon"],
    ]);
    const s = list[0]!;
    expect(s).toMatchObject({ average: 12.5, members: 6, assistantId: assistant.userId, plan: { name: "Ikeja Fellowship (Ojodu)", area: "Ojodu" } });
    expect(s.reasons.join(" ")).toMatch(/Tunde Assistant assists/);
    const going = s.plan.members.filter((m) => m.goes).map((m) => m.personId);
    expect(going).toHaveLength(2);

    // A group leader doesn't oversee fellowships: no suggestions, and can't multiply.
    expect(await multiplySuggestions(assistant)).toEqual([]);
    await expect(multiplyGroup(assistant, big.id, { name: "Mine", leaderId: assistant.userId, personIds: [] })).rejects.toBeInstanceOf(ForbiddenError);
    // Only this group's members can move.
    await expect(multiplyGroup(C.owner, big.id, { name: "Ojodu Fellowship", leaderId: assistant.userId, personIds: [...going, close.id] })).rejects.toThrow(/aren't in this group/);

    const newId = await multiplyGroup(C.owner, big.id, { name: "Ojodu Fellowship", leaderId: assistant.userId, location: "Ojodu Berger", personIds: going });
    const [created] = await runInTenant(C.orgId, null, (tx) => tx.select().from(groupsTable).where(eq(groupsTable.id, newId)));
    expect(created).toMatchObject({ name: "Ojodu Fellowship", kind: "house_fellowship", leaderId: assistant.userId, location: "Ojodu Berger" });
    const [old] = await runInTenant(C.orgId, null, (tx) => tx.select().from(groupsTable).where(eq(groupsTable.id, big.id)));
    expect(old!.assistantLeaderId).toBeNull(); // the assistant now leads the new group
    const inNew = await runInTenant(C.orgId, null, (tx) => tx.select().from(groupMembers).where(eq(groupMembers.groupId, newId)));
    const inOld = await runInTenant(C.orgId, null, (tx) => tx.select().from(groupMembers).where(and(eq(groupMembers.groupId, big.id))));
    expect(inNew.map((m) => m.personId).sort()).toEqual([...going].sort());
    expect(inOld).toHaveLength(4);
  });
});
