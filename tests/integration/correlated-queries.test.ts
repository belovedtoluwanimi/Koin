/**
 * Regression: correlated subqueries must reference the OUTER row. Drizzle renders
 * bare column names in single-table queries, so these counts used to be silently wrong.
 */
import { beforeAll, describe, expect, it } from "vitest";
import * as admin from "@/server/services/admin";
import { getAttention } from "@/server/services/attention";
import * as disc from "@/server/services/discipleship";
import * as groups from "@/server/services/groups";
import * as peopleSvc from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

let C: TestChurch;
beforeAll(async () => {
  C = await makeChurch("Counts");
});

describe("correlated counts", () => {
  it("role member counts", async () => {
    await C.member("followup_leader");
    await C.member("followup_leader");
    const roles = await admin.listRoles(C.owner);
    expect(roles.find((r) => r.systemKey === "followup_leader")!.members).toBe(2);
    expect(roles.find((r) => r.isOwner)!.members).toBe(1);
  });

  it("pathway step/participant counts and person last-seen", async () => {
    const [pw] = await disc.listPathways(C.owner);
    expect(pw!.steps).toBe(6);
    const p = await peopleSvc.createPerson(C.owner, { firstName: "Counted", status: "member" });
    await disc.enrolParticipant(C.owner, pw!.id, p.id);
    expect((await disc.listPathways(C.owner))[0]!.active).toBe(1);
    await peopleSvc.recordAttendance(C.owner, { personIds: [p.id], date: "2026-11-29", kind: "service" });
    const row = (await peopleSvc.listPeople(C.owner, { q: "Counted" })).rows[0]!;
    expect(String(row.lastSeen)).toContain("2026-11-29");
  });

  it("group member counts", async () => {
    const g = await groups.saveGroup(C.owner, null, { name: "Counted Group" });
    const a = await peopleSvc.createPerson(C.owner, { firstName: "Ga" });
    const b = await peopleSvc.createPerson(C.owner, { firstName: "Gb" });
    await groups.addGroupMembers(C.owner, g, [a.id, b.id]);
    await groups.recordGroupAttendance(C.owner, g, "2026-11-27", [a.id]);
    const row = (await groups.listGroups(C.owner)).find((x) => x.id === g)!;
    expect(row.members).toBe(2);
    expect(String(row.lastMet)).toContain("2026-11-27");
  });

  it("'ready for discipleship' excludes people already enrolled", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const enrolled = await peopleSvc.createPerson(C.owner, { firstName: "Enrolled", faithDecisionAt: today });
    const [pw] = await disc.listPathways(C.owner);
    await disc.enrolParticipant(C.owner, pw!.id, enrolled.id);
    const before = (await getAttention(C.owner)).find((a) => a.key === "discipleship.ready");
    expect(before?.people.some((p) => p.id === enrolled.id) ?? false).toBe(false);
    const waiting = await peopleSvc.createPerson(C.owner, { firstName: "Waiting", faithDecisionAt: today });
    const after = (await getAttention(C.owner)).find((a) => a.key === "discipleship.ready")!;
    expect(after.people.some((p) => p.id === waiting.id)).toBe(true);
    expect(after.count).toBe((before?.count ?? 0) + 1);
  });
});
