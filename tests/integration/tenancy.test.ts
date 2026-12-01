/**
 * Multi-tenancy & IDOR. Church A must never see or change Church B's data —
 * through services, through IDs, through search, or through raw SQL (RLS).
 */
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { loadOrgContext } from "@/server/authz/context";
import { db, runInTenant } from "@/server/db";
import { careCases, people, prayerRequests, TENANT_TABLES } from "@/server/db/schema";
import { NotFoundError } from "@/server/errors";
import * as care from "@/server/services/care";
import * as fu from "@/server/services/followup";
import * as groups from "@/server/services/groups";
import * as peopleSvc from "@/server/services/people";
import * as prayer from "@/server/services/prayer";
import { searchAll } from "@/server/services/search";
import * as disc from "@/server/services/discipleship";
import { makeChurch, makeUser, type TestChurch } from "../support/factory";

let A: TestChurch;
let B: TestChurch;
let bPersonId: string;
let bCaseId: string;
let bPrayerId: string;
let bGroupId: string;
let bTaskId: string;
let bFollowUpId: string;
let bPathwayId: string;

beforeAll(async () => {
  A = await makeChurch("Grace");
  B = await makeChurch("Hope");
  const visitor = await fu.createVisitor(B.owner, { firstName: "Bola", lastName: "Secret", phone: "+2348030000001" });
  bPersonId = visitor.personId;
  bFollowUpId = visitor.followUpId;
  bCaseId = (await care.createCase(B.owner, { personId: bPersonId, title: "Hope private matter", category: "family", note: "very private", notePrivate: true })).id;
  bPrayerId = (await prayer.createPrayer(B.owner, { body: "Hope confidential prayer", visibility: "community", personId: bPersonId })).id;
  bGroupId = await groups.saveGroup(B.owner, null, { name: "Hope Young Adults" });
  bTaskId = (await fu.createTask(B.owner, { personId: bPersonId, title: "Call", dueAt: new Date() })).id;
  bPathwayId = (await disc.listPathways(B.owner))[0]!.id;
});

describe("membership resolution", () => {
  it("a user who isn't a member gets no context for another church (slug probing)", async () => {
    const outsider = await makeUser("Outsider");
    expect(await loadOrgContext(outsider, B.slug)).toBeNull();
    expect(await loadOrgContext(A.owner.user, B.slug)).toBeNull();
    expect(await loadOrgContext(A.owner.user, "does-not-exist")).toBeNull();
    expect(await loadOrgContext(A.owner.user, "../etc")).toBeNull();
  });
});

describe("IDOR: Church A cannot reach Church B records by id", () => {
  it("people", async () => {
    await expect(peopleSvc.getPersonProfile(A.owner, bPersonId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(peopleSvc.updatePerson(A.owner, bPersonId, { firstName: "Hacked" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(peopleSvc.archivePerson(A.owner, bPersonId)).rejects.toBeInstanceOf(NotFoundError);
  });
  it("care cases", async () => {
    await expect(care.getCase(A.owner, bCaseId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(care.addCareNote(A.owner, bCaseId, "x", false)).rejects.toBeInstanceOf(NotFoundError);
    await expect(care.resolveCase(A.owner, bCaseId, "x")).rejects.toBeInstanceOf(NotFoundError);
    await expect(care.createCase(A.owner, { personId: bPersonId, title: "x x", category: "other" })).rejects.toBeInstanceOf(NotFoundError);
  });
  it("prayer requests (even community visibility)", async () => {
    await expect(prayer.getPrayer(A.owner, bPrayerId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(prayer.markPrayed(A.owner, bPrayerId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(prayer.markAnswered(A.owner, bPrayerId, "")).rejects.toBeInstanceOf(NotFoundError);
    expect((await prayer.listPrayer(A.owner, "all")).some((p) => p.id === bPrayerId)).toBe(false);
  });
  it("groups", async () => {
    await expect(groups.getGroup(A.owner, bGroupId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(groups.addGroupMembers(A.owner, bGroupId, [bPersonId])).rejects.toBeInstanceOf(NotFoundError);
  });
  it("follow-up tasks and journeys", async () => {
    await expect(fu.completeTask(A.owner, bTaskId, {})).rejects.toBeInstanceOf(NotFoundError);
    await expect(fu.reassignTask(A.owner, bTaskId, A.owner.userId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(fu.moveStage(A.owner, bFollowUpId, (await fu.listStages(A.owner))[1]!.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(fu.createTask(A.owner, { personId: bPersonId, title: "Steal", dueAt: new Date() })).rejects.toBeInstanceOf(NotFoundError);
  });
  it("discipleship", async () => {
    await expect(disc.getPathway(A.owner, bPathwayId)).rejects.toBeInstanceOf(NotFoundError);
    const aPerson = await peopleSvc.createPerson(A.owner, { firstName: "Ada" });
    await expect(disc.enrolParticipant(A.owner, bPathwayId, aPerson.id)).rejects.toBeInstanceOf(NotFoundError);
  });
  it("cannot assign Church B staff to Church A work", async () => {
    const aPerson = await peopleSvc.createPerson(A.owner, { firstName: "Ayo" });
    await expect(
      fu.createTask(A.owner, { personId: aPerson.id, title: "Call", dueAt: new Date(), assignedToId: B.owner.userId }),
    ).rejects.toThrow(/isn't part of this church/);
  });
});

describe("lists and search never include another church's data", () => {
  it("people list and search", async () => {
    const list = await peopleSvc.listPeople(A.owner, { q: "Bola" });
    expect(list.rows).toHaveLength(0);
    const results = await searchAll(A.owner, "Hope");
    expect(results.find((r) => [bPersonId, bCaseId, bPrayerId, bGroupId].includes(r.id))).toBeUndefined();
    const results2 = await searchAll(A.owner, "Secret");
    expect(results2).toHaveLength(0);
  });
  it("exports only contain own people", async () => {
    await peopleSvc.createPerson(A.owner, { firstName: "Exported", lastName: "Alpha" });
    const csv = await peopleSvc.exportPeopleCsv(A.owner);
    expect(csv).toContain("Exported");
    expect(csv).not.toContain("Bola");
  });
});

describe("database layer: Row-Level Security", () => {
  it("raw queries in Church A's scope cannot read Church B rows even without a WHERE clause", async () => {
    const rows = await runInTenant(A.orgId, A.owner.userId, (tx) => tx.select({ id: people.id, org: people.organizationId }).from(people));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.org === A.orgId)).toBe(true);
    const cases = await runInTenant(A.orgId, A.owner.userId, (tx) => tx.select().from(careCases));
    expect(cases.find((c) => c.id === bCaseId)).toBeUndefined();
  });

  it("writes into another tenant are rejected by the policy", async () => {
    await expect(
      runInTenant(A.orgId, A.owner.userId, (tx) =>
        tx.insert(prayerRequests).values({ organizationId: B.orgId, body: "injected" }),
      ),
    ).rejects.toThrow();
    // Updating B's rows from A's scope silently affects zero rows.
    const updated = await runInTenant(A.orgId, A.owner.userId, (tx) =>
      tx.update(people).set({ firstName: "Pwned" }).where(sql`true`).returning({ org: people.organizationId }),
    );
    expect(updated.every((r) => r.org === A.orgId)).toBe(true);
  });

  it("with no tenant set, tenant tables are invisible (fail closed)", async () => {
    for (const t of TENANT_TABLES) {
      const res = await db().execute<{ n: number }>(sql.raw(`select count(*)::int as n from "${t}"`));
      expect(Number(res[0]!.n), t).toBe(0);
    }
  });

  it("every tenant table has RLS enabled and forced", async () => {
    const rows = await db().execute<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(
      sql`select relname, relrowsecurity, relforcerowsecurity from pg_class where relname in ${TENANT_TABLES as unknown as string[]}`,
    );
    expect(rows).toHaveLength(TENANT_TABLES.length);
    for (const r of rows) {
      expect(r.relrowsecurity, r.relname).toBe(true);
      expect(r.relforcerowsecurity, r.relname).toBe(true);
    }
  });
});
