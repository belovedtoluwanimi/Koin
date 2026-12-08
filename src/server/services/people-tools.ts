import "server-only";
import { and, count, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { q } from "@/server/db/sql";
import {
  absenceReviews,
  activities,
  attendance,
  automationRuns,
  careCases,
  discipleshipParticipants,
  donations,
  eventRegistrations,
  followUps,
  followUpTasks,
  groupMembers,
  groups as groupsTable,
  householdMembers,
  households,
  messages,
  people,
  prayerRequests,
} from "@/server/db/schema";
import { NotFoundError, ValidationError } from "@/server/errors";
import { recordActivity } from "./activity";
import { audit } from "./audit";
import { addGroupMembers } from "./groups";
import { assertWithinLimit } from "./limits";
import { assertTeamMember, displayName, peopleWhere, type PeopleFilter } from "./people";

/* ─────────────────────────── Bulk actions ─────────────────────────── */

export const BULK_LIMIT = 500;

export const bulkActionInput = z.discriminatedUnion("type", [
  z.object({ type: z.literal("add_tag"), tag: z.string().trim().toLowerCase().min(1, "Write a tag").max(40) }),
  z.object({ type: z.literal("remove_tag"), tag: z.string().trim().toLowerCase().min(1, "Write a tag").max(40) }),
  z.object({ type: z.literal("status"), status: z.enum(["visitor", "regular", "member", "inactive"]) }),
  z.object({ type: z.literal("leader"), userId: z.uuid().nullable() }),
  z.object({ type: z.literal("group"), groupId: z.uuid("Choose a group") }),
  z.object({ type: z.literal("archive") }),
]);
export type BulkAction = z.infer<typeof bulkActionInput>;
/** Either the ticked people, or everyone matching the list's filter. */
export type BulkTarget = { ids?: string[]; filter?: PeopleFilter };

async function resolveTarget(tx: Tx, ctx: Ctx, t: BulkTarget) {
  const where = t.ids
    ? and(eq(people.organizationId, ctx.orgId), isNull(people.deletedAt), inArray(people.id, [...new Set(t.ids)].filter((v) => z.uuid().safeParse(v).success).slice(0, BULK_LIMIT + 1)))
    : t.filter
      ? peopleWhere(ctx.orgId, { ...t.filter, archived: false })
      : undefined;
  if (!where) throw new ValidationError("Choose who to change.");
  const rows = await tx
    .select({ id: people.id, status: people.status, tags: people.tags, firstName: people.firstName, lastName: people.lastName, preferredName: people.preferredName })
    .from(people)
    .where(where)
    .limit(BULK_LIMIT + 1);
  if (rows.length === 0) throw new ValidationError("No one to change.");
  if (rows.length > BULK_LIMIT) throw new ValidationError(`That's more than ${BULK_LIMIT} people. Narrow the filter and change them in smaller batches.`);
  return rows;
}

const ACTION_SUMMARY: Record<BulkAction["type"], string> = {
  add_tag: "Tagged",
  remove_tag: "Removed a tag from",
  status: "Changed the status of",
  leader: "Changed the leader of",
  group: "Added to a group",
  archive: "Archived",
};

/** Changes up to 500 people at once. One audit entry records who, what and how many. */
export async function bulkUpdatePeople(ctx: Ctx, target: BulkTarget, raw: unknown): Promise<number> {
  const action = bulkActionInput.parse(raw);
  ctx.require(action.type === "archive" ? "people.delete" : action.type === "group" ? "people.view" : "people.edit");

  if (action.type === "group") {
    const ids = (await ctx.run((tx) => resolveTarget(tx, ctx, target))).map((r) => r.id);
    // Group rules (who may add, one fellowship per person) live in the groups service.
    const n = await addGroupMembers(ctx, action.groupId, ids);
    await ctx.run((tx) => audit(tx, ctx, { action: "people.bulk_updated", summary: `Added ${n} people to a group`, resourceType: "group", resourceId: action.groupId, metadata: { count: n, action: "group" } }));
    return n;
  }

  return ctx.run(async (tx) => {
    const rows = await resolveTarget(tx, ctx, target);
    const ids = rows.map((r) => r.id);
    const now = new Date();
    switch (action.type) {
      case "add_tag":
        await tx
          .update(people)
          .set({ tags: sql`array_append(${people.tags}, ${action.tag}::text)`, updatedAt: now })
          .where(and(inArray(people.id, ids), sql`not (${action.tag}::text = any(${people.tags}))`));
        break;
      case "remove_tag":
        await tx.update(people).set({ tags: sql`array_remove(${people.tags}, ${action.tag}::text)`, updatedAt: now }).where(inArray(people.id, ids));
        break;
      case "status": {
        const changing = rows.filter((r) => r.status !== action.status);
        if (changing.length) {
          await tx.update(people).set({ status: action.status, updatedAt: now }).where(inArray(people.id, changing.map((r) => r.id)));
          for (const r of changing) {
            await recordActivity(tx, ctx, { personId: r.id, type: "person.status", summary: `Status changed to ${action.status}`, permission: "people.view", resourceType: "person", resourceId: r.id });
          }
          if (action.status === "member") {
            const { fireTrigger } = await import("./automation-engine");
            for (const r of changing) await fireTrigger(ctx, tx, "became_member", { personId: r.id }, `member:${r.id}`);
          }
        }
        break;
      }
      case "leader":
        await assertTeamMember(tx, ctx.orgId, action.userId);
        await tx.update(people).set({ assignedLeaderId: action.userId, updatedAt: now }).where(inArray(people.id, ids));
        break;
      case "archive":
        await tx.update(people).set({ deletedAt: now }).where(inArray(people.id, ids));
        break;
    }
    await audit(tx, ctx, {
      action: action.type === "archive" ? "person.deleted" : "people.bulk_updated",
      summary: `${ACTION_SUMMARY[action.type]} ${ids.length} ${ids.length === 1 ? "person" : "people"}${"tag" in action ? ` (“${action.tag}”)` : "status" in action ? ` to ${action.status}` : ""}`,
      resourceType: "person",
      metadata: { count: ids.length, action: action.type, ...(ids.length <= 50 ? { ids } : {}) },
    });
    return ids.length;
  });
}

/* ─────────────────────────── Restore ─────────────────────────── */

export async function restorePerson(ctx: Ctx, id: string) {
  ctx.require("people.delete");
  if (!z.uuid().safeParse(id).success) throw new NotFoundError("We couldn't find that person.");
  return ctx.run(async (tx) => {
    const [p] = await tx.select().from(people).where(and(eq(people.id, id), eq(people.organizationId, ctx.orgId)));
    if (!p) throw new NotFoundError("We couldn't find that person.");
    if (!p.deletedAt) return p;
    if (p.mergedIntoId) throw new ValidationError("This record was merged into another, so it can't be restored. Open the person it was merged into instead.");
    await assertWithinLimit(tx, ctx.orgId, "people");
    await tx.update(people).set({ deletedAt: null }).where(eq(people.id, p.id));
    await audit(tx, ctx, { action: "person.restored", summary: `Restored ${displayName(p)}`, resourceType: "person", resourceId: p.id });
    await recordActivity(tx, ctx, { personId: p.id, type: "person.restored", summary: "Restored to the directory", permission: "people.view", resourceType: "person", resourceId: p.id });
    return p;
  });
}

/* ─────────────────────────── Duplicates ─────────────────────────── */

export type DuplicateMatch = { id: string; name: string; phone: string | null; email: string | null; status: string; reason: string };
const digits = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

/**
 * People who are probably the same person: the same email, the same phone
 * number (by its last ten digits, so +234 803… and 0803… match), or the same
 * full name.
 */
export async function findDuplicates(
  tx: Tx,
  orgId: string,
  p: { firstName?: string | null; lastName?: string | null; email?: string | null; phone?: string | null },
  excludeId?: string,
): Promise<DuplicateMatch[]> {
  const email = (p.email ?? "").trim().toLowerCase();
  const phone = digits(p.phone).slice(-10);
  const first = (p.firstName ?? "").trim().toLowerCase();
  const last = (p.lastName ?? "").trim().toLowerCase();
  const conds = [
    email ? sql`lower(${people.email}) = ${email}` : undefined,
    phone.length >= 7 ? sql`right(regexp_replace(coalesce(${people.phone}, ''), '\\D', '', 'g'), 10) = ${phone}` : undefined,
    first && last ? sql`lower(${people.firstName}) = ${first} and lower(${people.lastName}) = ${last}` : undefined,
  ].filter(Boolean);
  if (conds.length === 0) return [];
  const rows = await tx
    .select({ id: people.id, firstName: people.firstName, lastName: people.lastName, preferredName: people.preferredName, email: people.email, phone: people.phone, status: people.status })
    .from(people)
    .where(and(eq(people.organizationId, orgId), isNull(people.deletedAt), excludeId ? ne(people.id, excludeId) : undefined, or(...conds)))
    .limit(5);
  return rows.map((r) => ({
    id: r.id,
    name: displayName(r),
    phone: r.phone,
    email: r.email,
    status: r.status,
    reason:
      email && (r.email ?? "").toLowerCase() === email
        ? "Same email"
        : phone.length >= 7 && digits(r.phone).slice(-10) === phone
          ? "Same phone number"
          : "Same name",
  }));
}

export async function duplicatesFor(ctx: Ctx, input: { firstName?: string; lastName?: string; email?: string | null; phone?: string | null }, excludeId?: string) {
  ctx.require("people.view");
  return ctx.run((tx) => findDuplicates(tx, ctx.orgId, input, excludeId));
}

export async function possibleDuplicatesOf(ctx: Ctx, personId: string) {
  ctx.require("people.view");
  return ctx.run(async (tx) => {
    const [p] = await tx.select().from(people).where(and(eq(people.id, personId), eq(people.organizationId, ctx.orgId), isNull(people.deletedAt)));
    if (!p) return [];
    return findDuplicates(tx, ctx.orgId, p, p.id);
  });
}

/* ─────────────────────────── Merge ─────────────────────────── */

async function loadLive(tx: Tx, orgId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw new NotFoundError("We couldn't find that person.");
  const [p] = await tx.select().from(people).where(and(eq(people.id, id), eq(people.organizationId, orgId), isNull(people.deletedAt)));
  if (!p) throw new NotFoundError("We couldn't find that person.");
  return p;
}

/** What each record holds, so the merge screen can show what moves. */
async function holdings(tx: Tx, personId: string) {
  const n = async (table: typeof attendance | typeof groupMembers | typeof followUps | typeof careCases | typeof prayerRequests | typeof discipleshipParticipants | typeof messages) =>
    (await tx.select({ n: count() }).from(table).where(eq(table.personId, personId)))[0]?.n ?? 0;
  return {
    attendance: await n(attendance),
    groups: await n(groupMembers),
    followUps: await n(followUps),
    care: await n(careCases),
    prayer: await n(prayerRequests),
    discipleship: await n(discipleshipParticipants),
    messages: await n(messages),
  };
}

export async function mergePreview(ctx: Ctx, keepId: string, otherId: string) {
  ctx.require("people.edit");
  ctx.require("people.delete");
  if (keepId === otherId) throw new ValidationError("Choose two different people.");
  return ctx.run(async (tx) => {
    const [a, b] = [await loadLive(tx, ctx.orgId, keepId), await loadLive(tx, ctx.orgId, otherId)];
    return { keep: { person: a, holds: await holdings(tx, a.id) }, other: { person: b, holds: await holdings(tx, b.id) } };
  });
}

const STATUS_RANK = { inactive: 0, visitor: 1, regular: 2, member: 3 } as const;
const earliest = (x: string | null, y: string | null) => (x && y ? (x < y ? x : y) : (x ?? y));

/**
 * Merges `otherId` into `keepId`. Everything linked to the other record moves
 * across: attendance, groups, follow-up, care, prayer, discipleship,
 * messages, timeline, household and event registrations. Blank details on
 * the kept record are filled from the other; tags and ministries are combined.
 * The other record is archived and marked as merged, so it can't be restored.
 */
export async function mergePeople(ctx: Ctx, keepId: string, otherId: string) {
  ctx.require("people.edit");
  ctx.require("people.delete");
  if (keepId === otherId) throw new ValidationError("Choose two different people.");
  return ctx.run(async (tx) => {
    const a = await loadLive(tx, ctx.orgId, keepId);
    const b = await loadLive(tx, ctx.orgId, otherId);

    // Rows that would clash with one the kept person already has are dropped; the rest move.
    await tx.delete(attendance).where(
      and(
        eq(attendance.personId, b.id),
        sql`(exists (select 1 from ${attendance} a2 where a2.person_id = ${a.id} and a2.date = ${q(attendance.date)} and a2.kind = ${q(attendance.kind)}
          and a2.group_id is not distinct from ${q(attendance.groupId)} and a2.occurrence_id is not distinct from ${q(attendance.occurrenceId)} and a2.event_id is not distinct from ${q(attendance.eventId)})
          or (${q(attendance.occurrenceId)} is not null and exists (select 1 from ${attendance} a3 where a3.person_id = ${a.id} and a3.occurrence_id = ${q(attendance.occurrenceId)}))
          or (${q(attendance.eventId)} is not null and exists (select 1 from ${attendance} a4 where a4.person_id = ${a.id} and a4.event_id = ${q(attendance.eventId)})))`,
      ),
    );
    await tx.update(attendance).set({ personId: a.id }).where(eq(attendance.personId, b.id));

    await tx.delete(groupMembers).where(and(eq(groupMembers.personId, b.id), sql`${q(groupMembers.groupId)} in (select group_id from ${groupMembers} where person_id = ${a.id})`));
    await tx.update(groupMembers).set({ personId: a.id }).where(eq(groupMembers.personId, b.id));

    await tx.delete(absenceReviews).where(and(eq(absenceReviews.personId, b.id), sql`${q(absenceReviews.lastSeen)} in (select last_seen from ${absenceReviews} where person_id = ${a.id})`));
    await tx.update(absenceReviews).set({ personId: a.id }).where(eq(absenceReviews.personId, b.id));

    // Discipleship: if both are on the same pathway, the kept person's progress stays.
    await tx.delete(discipleshipParticipants).where(
      and(eq(discipleshipParticipants.personId, b.id), sql`${q(discipleshipParticipants.pathwayId)} in (select pathway_id from ${discipleshipParticipants} where person_id = ${a.id})`),
    );
    await tx.update(discipleshipParticipants).set({ personId: a.id }).where(eq(discipleshipParticipants.personId, b.id));

    await tx.delete(eventRegistrations).where(and(eq(eventRegistrations.personId, b.id), sql`${q(eventRegistrations.eventId)} in (select event_id from ${eventRegistrations} where person_id = ${a.id})`));
    await tx.update(eventRegistrations).set({ personId: a.id }).where(eq(eventRegistrations.personId, b.id));

    const [aHome] = await tx.select().from(householdMembers).where(eq(householdMembers.personId, a.id));
    if (aHome) await tx.delete(householdMembers).where(eq(householdMembers.personId, b.id));
    else await tx.update(householdMembers).set({ personId: a.id }).where(eq(householdMembers.personId, b.id));
    await tx.update(households).set({ primaryContactId: a.id }).where(eq(households.primaryContactId, b.id));

    // Old giving records (from before giving was taken out of KOIN) move too, so nothing is left pointing at the archived record.
    for (const table of [followUps, followUpTasks, careCases, prayerRequests, messages, activities, donations, automationRuns] as const) {
      await tx.update(table).set({ personId: a.id }).where(eq(table.personId, b.id));
    }

    // Details: keep what the kept record has, fill blanks from the other.
    const takePhone = !a.phone && !!b.phone;
    const samePhone = !!a.phone && !!b.phone && digits(a.phone).slice(-10) === digits(b.phone).slice(-10);
    const optOut = takePhone ? b.whatsappOptOutAt : samePhone ? (a.whatsappOptOutAt ?? b.whatsappOptOutAt) : a.whatsappOptOutAt;
    const takeEmail = !a.email && !!b.email;
    const sameEmail = !!a.email && !!b.email && a.email.toLowerCase() === b.email.toLowerCase();
    const fill = <K extends keyof typeof a>(k: K) => (a[k] ?? b[k]) as (typeof a)[K];
    // A membership number is unique, so the duplicate gives up its number before the kept record takes it.
    if (!a.membershipNumber && b.membershipNumber) await tx.update(people).set({ membershipNumber: null }).where(eq(people.id, b.id));
    await tx
      .update(people)
      .set({
        membershipNumber: fill("membershipNumber"),
        custom: { ...b.custom, ...a.custom },
        preferredName: fill("preferredName"),
        email: fill("email"),
        phone: fill("phone"),
        dateOfBirth: fill("dateOfBirth"),
        gender: a.gender || b.gender,
        address: fill("address"),
        city: fill("city"),
        photoFileId: fill("photoFileId"),
        faithDecisionAt: earliest(a.faithDecisionAt, b.faithDecisionAt),
        firstVisitAt: earliest(a.firstVisitAt, b.firstVisitAt),
        joinedAt: earliest(a.joinedAt, b.joinedAt),
        assignedLeaderId: fill("assignedLeaderId"),
        maritalStatus: fill("maritalStatus"),
        weddingAnniversary: fill("weddingAnniversary"),
        status: STATUS_RANK[b.status] > STATUS_RANK[a.status] ? b.status : a.status,
        tags: [...new Set([...a.tags, ...b.tags])].slice(0, 30),
        ministries: [...new Set([...a.ministries, ...b.ministries])].slice(0, 20),
        notes: a.notes && b.notes && a.notes !== b.notes ? `${a.notes}\n\n${b.notes}`.slice(0, 5000) : fill("notes"),
        // Consent follows the phone number and email address it was given for; a STOP always wins.
        whatsappOptOutAt: optOut,
        whatsappOptIn: !optOut && (takePhone ? b.whatsappOptIn : samePhone ? a.whatsappOptIn || b.whatsappOptIn : a.whatsappOptIn),
        phoneFlaggedAt: takePhone ? b.phoneFlaggedAt : a.phoneFlaggedAt,
        emailOptOutAt: takeEmail ? b.emailOptOutAt : sameEmail ? (a.emailOptOutAt ?? b.emailOptOutAt) : a.emailOptOutAt,
      })
      .where(eq(people.id, a.id));
    await tx.update(people).set({ deletedAt: new Date(), mergedIntoId: a.id }).where(eq(people.id, b.id));

    await recordActivity(tx, ctx, { personId: a.id, type: "person.merged", summary: `Merged with a duplicate record (${displayName(b)})`, permission: "people.view", resourceType: "person", resourceId: a.id });
    await audit(tx, ctx, {
      action: "person.merged",
      summary: `Merged ${displayName(b)} into ${displayName(a)}`,
      resourceType: "person",
      resourceId: a.id,
      metadata: { mergedId: b.id },
    });
    return a.id;
  });
}

/* ─────────────────────────── Filter choices ─────────────────────────── */

/** What the People filters and bulk actions can offer: groups, ministries and tags in use. */
export async function peopleFilterOptions(ctx: Ctx) {
  ctx.require("people.view");
  return ctx.run(async (tx) => {
    const groupRows = await tx
      .select({ id: groupsTable.id, name: groupsTable.name, kind: groupsTable.kind })
      .from(groupsTable)
      .where(and(eq(groupsTable.organizationId, ctx.orgId), isNull(groupsTable.deletedAt)))
      .orderBy(groupsTable.name);
    const tagRows = await tx.execute<{ tag: string }>(
      sql`select distinct unnest(tags) as tag from people where organization_id = ${ctx.orgId} and deleted_at is null order by 1 limit 200`,
    );
    const ministryRows = await tx.execute<{ m: string }>(
      sql`select distinct unnest(ministries) as m from people where organization_id = ${ctx.orgId} and deleted_at is null order by 1 limit 100`,
    );
    return { groups: groupRows, tags: tagRows.map((r) => r.tag), ministries: ministryRows.map((r) => r.m) };
  });
}

/** For an archived record merged into another: where it went. */
export async function mergedTarget(ctx: Ctx, id: string) {
  ctx.require("people.view");
  if (!z.uuid().safeParse(id).success) return null;
  return ctx.run(async (tx) => {
    const [p] = await tx.select({ to: people.mergedIntoId }).from(people).where(and(eq(people.id, id), eq(people.organizationId, ctx.orgId)));
    return p?.to ?? null;
  });
}
