/** Absence reviews: one per absence, given to the right leader, a message only when someone approves it. */
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { addDays, todayIn } from "@/lib/dates";
import { systemCtx } from "@/server/authz/context";
import { runInTenant } from "@/server/db";
import { absenceReviews, attendance, groupMembers, groups, integrations, messages } from "@/server/db/schema";
import { encryptJson } from "@/server/encryption";
import { ForbiddenError } from "@/server/errors";
import * as absence from "@/server/services/absence";
import { listActivities } from "@/server/services/activity";
import { getAttention } from "@/server/services/attention";
import { createPerson } from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

async function seen(C: TestChurch, personId: string, daysAgo: number[]) {
  const today = todayIn(C.owner.org.timezone);
  await runInTenant(C.orgId, null, (tx) =>
    tx.insert(attendance).values(daysAgo.map((d) => ({ organizationId: C.orgId, personId, kind: "service" as const, date: addDays(today, -d) }))),
  );
}

/** A church that records weekly, with one regular who keeps coming. */
async function recordingChurch(name: string) {
  const C = await makeChurch(name);
  const keeps = await createPerson(C.owner, { firstName: "Keeps", lastName: "Coming", status: "member" });
  await seen(C, keeps.id, [0, 7, 14, 21, 28, 35, 42]);
  return C;
}
const reviews = (C: TestChurch) => runInTenant(C.orgId, null, (tx) => tx.select().from(absenceReviews).where(eq(absenceReviews.organizationId, C.orgId)));

describe("absence reviews", () => {
  it("missing three weeks opens one review, given to their group leader; scanning again adds nothing", async () => {
    const C = await recordingChurch("Absence group");
    const leader = await C.member("house_fellowship_leader", "Fellowship Leader");
    const ada = await createPerson(C.owner, { firstName: "Ada", lastName: "Away", status: "member", phone: "+234 803 700 0001", whatsappOptIn: true });
    await seen(C, ada.id, [24, 31, 38, 45]);
    await runInTenant(C.orgId, null, async (tx) => {
      const [g] = await tx.insert(groups).values({ organizationId: C.orgId, name: "Lekki Fellowship", kind: "house_fellowship", leaderId: leader.userId }).returning();
      await tx.insert(groupMembers).values({ organizationId: C.orgId, groupId: g!.id, personId: ada.id });
    });

    expect((await absence.scanAbsences(systemCtx(C.orgId))).opened).toBe(1);
    expect((await absence.scanAbsences(systemCtx(C.orgId))).opened).toBe(0);
    const [r] = await reviews(C);
    expect(r).toMatchObject({ personId: ada.id, status: "open", assignedToId: leader.userId, assignedBecause: "group" });

    // The leader sees it as theirs, with a draft from the church's template.
    const mine = await absence.listAbsenceReviews(leader, "mine");
    expect(mine).toHaveLength(1);
    expect(mine[0]!.groupName).toBe("Lekki Fellowship");
    expect(mine[0]!.draft).toMatch(/^Hi Ada, we've missed you at /);
    // Only leaders who edit people see everyone's.
    await expect(absence.listAbsenceReviews(leader, "all")).rejects.toBeInstanceOf(ForbiddenError);
    expect((await getAttention(leader)).find((a) => a.key === "people.absent")?.count).toBe(1);

    const timeline = await listActivities(C.owner, { personId: ada.id, permissions: C.owner.permissions });
    expect(timeline.some((t) => t.summary.startsWith("Not seen since"))).toBe(true);
  });

  it("with no group, leader or follow-up person, a pastor gets it", async () => {
    const C = await recordingChurch("Absence pastor");
    const pastor = await C.member("pastor", "Pastor P");
    const p = await createPerson(C.owner, { firstName: "Solo", status: "regular" });
    await seen(C, p.id, [25, 32, 39]);
    await absence.scanAbsences(systemCtx(C.orgId));
    const [r] = await reviews(C);
    expect(r).toMatchObject({ assignedToId: pastor.userId, assignedBecause: "pastor" });
  });

  it("an approved message is sent once and recorded; without consent nothing is sent", async () => {
    const C = await recordingChurch("Absence send");
    await runInTenant(C.orgId, null, (tx) =>
      tx.insert(integrations).values({ organizationId: C.orgId, provider: "whatsapp", status: "connected", encryptedConfig: encryptJson({ accessToken: "test", phoneNumberId: "000" }) }),
    );
    const yes = await createPerson(C.owner, { firstName: "Yes", status: "member", phone: "+234 803 700 0101", whatsappOptIn: true });
    const no = await createPerson(C.owner, { firstName: "No", status: "member", phone: "+234 803 700 0102", whatsappOptIn: false });
    await seen(C, yes.id, [24, 31, 38]);
    await seen(C, no.id, [24, 31, 38]);
    await absence.scanAbsences(systemCtx(C.orgId));
    const all = await reviews(C);
    const rYes = all.find((r) => r.personId === yes.id)!;
    const rNo = all.find((r) => r.personId === no.id)!;

    await absence.sendAbsenceMessage(C.owner, rYes.id, { channel: "whatsapp", body: "Hi Yes, we've missed you!" });
    const after = (await reviews(C)).find((r) => r.id === rYes.id)!;
    expect(after.status).toBe("reached_out");
    const [m] = await runInTenant(C.orgId, null, (tx) => tx.select().from(messages).where(eq(messages.id, after.messageId!)));
    expect(m).toMatchObject({ body: "Hi Yes, we've missed you!", status: "queued" });
    await expect(absence.sendAbsenceMessage(C.owner, rYes.id, { channel: "whatsapp", body: "Again" })).rejects.toThrow(/already been sent/);

    await expect(absence.sendAbsenceMessage(C.owner, rNo.id, { channel: "whatsapp", body: "Hi" })).rejects.toThrow(/hasn't agreed/);
    const untouched = (await reviews(C)).find((r) => r.id === rNo.id)!;
    expect(untouched).toMatchObject({ status: "open", messageId: null });
    const theirs = await runInTenant(C.orgId, null, (tx) => tx.select().from(messages).where(eq(messages.personId, no.id)));
    expect(theirs).toHaveLength(0);
  });

  it("resolving removes it from attention; volunteers can only act on their own", async () => {
    const C = await recordingChurch("Absence resolve");
    const other = await C.member("house_fellowship_leader", "Not theirs");
    const p = await createPerson(C.owner, { firstName: "Resolve", status: "member" });
    await seen(C, p.id, [24, 31, 38]);
    await absence.scanAbsences(systemCtx(C.orgId));
    const [r] = await reviews(C);
    await expect(absence.updateAbsenceReview(other, r!.id, { status: "resolved" })).rejects.toBeInstanceOf(ForbiddenError);

    expect((await getAttention(C.owner)).find((a) => a.key === "people.absent")?.count).toBe(1);
    await absence.updateAbsenceReview(C.owner, r!.id, { status: "resolved", outcome: "Travelling for work, back in January" });
    expect((await getAttention(C.owner)).find((a) => a.key === "people.absent")).toBeUndefined();
    const [closed] = await reviews(C);
    expect(closed).toMatchObject({ status: "resolved", outcome: "Travelling for work, back in January", resolvedById: C.owner.userId });
    await expect(absence.updateAbsenceReview(C.owner, r!.id, { status: "dismissed" })).rejects.toThrow(/already closed/);
    expect((await absence.listAbsenceReviews(C.owner, "closed")).map((x) => x.id)).toEqual([r!.id]);
  });

  it("someone who comes back is resolved automatically; a later absence opens a new review", async () => {
    const C = await recordingChurch("Absence return");
    const p = await createPerson(C.owner, { firstName: "Back", status: "member" });
    await seen(C, p.id, [24, 31, 38]);
    await absence.scanAbsences(systemCtx(C.orgId));
    await seen(C, p.id, [0]);
    expect((await absence.scanAbsences(systemCtx(C.orgId))).returned).toBe(1);
    const [r] = await reviews(C);
    expect(r!.status).toBe("resolved");
    expect(r!.outcome).toMatch(/^Came back on /);
  });

  it("leaders can give reviews to someone else in bulk", async () => {
    const C = await recordingChurch("Absence assign");
    const helper = await C.member("followup_team", "Helper");
    for (const n of ["A", "B"]) {
      const p = await createPerson(C.owner, { firstName: n, status: "member" });
      await seen(C, p.id, [24, 31, 38]);
    }
    await absence.scanAbsences(systemCtx(C.orgId));
    const ids = (await reviews(C)).map((r) => r.id);
    expect(await absence.assignAbsenceReviews(C.owner, ids, helper.userId)).toBe(2);
    expect(await absence.listAbsenceReviews(helper, "mine")).toHaveLength(2);
    await expect(absence.assignAbsenceReviews(helper, ids, helper.userId)).rejects.toBeInstanceOf(ForbiddenError);
  });
});
