import "server-only";
import { and, asc, count, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import { q } from "@/server/db/sql";
import type { Tx } from "@/server/db";
import { activities, attendance, groupMembers, groups, people, users } from "@/server/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { recordActivity } from "./activity";
import { audit } from "./audit";
import { assertTeamMember, recordAttendance } from "./people";

export const GROUP_KINDS = ["sunday_school", "house_fellowship", "small_group"] as const;
export type GroupKind = (typeof GROUP_KINDS)[number];
/** Kinds where each person belongs to one group at most (moving someone takes them out of the old one). */
export const PLACEMENT_KINDS = ["sunday_school", "house_fellowship"] as const;
export type PlacementKind = (typeof PLACEMENT_KINDS)[number];
const OVERSIGHT = { sunday_school: "groups.sunday_school", house_fellowship: "groups.house_fellowship" } as const;

/** Can this person run every group of this kind (Superintendent / Coordinator, or groups.manage)? */
export function oversees(ctx: Ctx, kind: string): boolean {
  if (ctx.can("groups.manage")) return true;
  return kind in OVERSIGHT && ctx.can(OVERSIGHT[kind as PlacementKind]);
}

/** Kinds offered in the group form: for a new group, what this person may create; when editing, what it may become. */
export function kindOptions(ctx: Ctx, current?: string): { value: GroupKind; label: string }[] {
  const label = { sunday_school: "Sunday school class", house_fellowship: "House fellowship", small_group: "Small group (other)" } as const;
  let kinds: GroupKind[];
  if (current) kinds = oversees(ctx, current) ? overseenKinds(ctx) : [current as GroupKind];
  else {
    const over = overseenKinds(ctx);
    kinds = ctx.can("groups.manage") ? [...GROUP_KINDS] : over.length ? over : ["small_group"];
  }
  return kinds.map((k) => ({ value: k, label: label[k] }));
}

/** The kinds this person oversees. */
export function overseenKinds(ctx: Ctx): GroupKind[] {
  return GROUP_KINDS.filter((k) => oversees(ctx, k));
}

/**
 * groups.manage → every group. Sunday school / house fellowship overseers → every group of that kind.
 * groups.view → groups the user leads or assists. Shared by lists, detail pages, search and reports.
 */
export function groupVisibility(ctx: Ctx): SQL | undefined {
  const base = and(eq(groups.organizationId, ctx.orgId), isNull(groups.deletedAt));
  if (ctx.can("groups.manage")) return base;
  const kinds = overseenKinds(ctx);
  const own = ctx.can("groups.view") && ctx.userId ? or(eq(groups.leaderId, ctx.userId), eq(groups.assistantLeaderId, ctx.userId)) : undefined;
  const scope = [own, kinds.length ? inArray(groups.kind, kinds) : undefined].filter(Boolean) as SQL[];
  if (scope.length === 0) return undefined;
  return and(base, or(...scope));
}

function requireGroupAccess(ctx: Ctx) {
  const v = groupVisibility(ctx);
  if (!v) throw new ForbiddenError();
  return v;
}

export async function listGroups(ctx: Ctx) {
  const v = requireGroupAccess(ctx);
  return ctx.run((tx) =>
    tx
      .select({
        id: groups.id,
        name: groups.name,
        category: groups.category,
        kind: groups.kind,
        meetingDay: groups.meetingDay,
        meetingTime: groups.meetingTime,
        location: groups.location,
        isActive: groups.isActive,
        leaderName: users.name,
        members: sql<number>`(select count(*)::int from ${groupMembers} where ${q(groupMembers.groupId)} = ${q(groups.id)})`,
        lastMet: sql<string | null>`(select max(${attendance.date}) from ${attendance} where ${q(attendance.groupId)} = ${q(groups.id)})`,
      })
      .from(groups)
      .leftJoin(users, eq(users.id, groups.leaderId))
      .where(v)
      .orderBy(desc(groups.isActive), asc(groups.name))
      .limit(300),
  );
}

export async function loadGroup(tx: Tx, ctx: Ctx, id: string) {
  if (!z.uuid().safeParse(id).success) throw new NotFoundError("We couldn't find that group.");
  const [g] = await tx
    .select()
    .from(groups)
    .where(and(eq(groups.id, id), requireGroupAccess(ctx)))
    .limit(1);
  if (!g) throw new NotFoundError("We couldn't find that group.");
  return g;
}

/** Leaders of a group (and overseers of its kind) may manage its members and attendance. */
export function canLead(ctx: Ctx, g: { kind: string; leaderId: string | null; assistantLeaderId: string | null }) {
  return oversees(ctx, g.kind) || (!!ctx.userId && (g.leaderId === ctx.userId || g.assistantLeaderId === ctx.userId));
}

export async function getGroup(ctx: Ctx, id: string) {
  return ctx.run(async (tx) => {
    const g = await loadGroup(tx, ctx, id);
    const members = await tx
      .select({
        personId: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        phone: people.phone,
        joinedAt: groupMembers.joinedAt,
        attended: sql<number>`(select count(*)::int from ${attendance} a where a.person_id = ${q(people.id)} and a.group_id = ${g.id} and a.date > current_date - 56)`,
        lastAttended: sql<string | null>`(select max(a.date) from ${attendance} a where a.person_id = ${q(people.id)} and a.group_id = ${g.id})`,
      })
      .from(groupMembers)
      .innerJoin(people, eq(people.id, groupMembers.personId))
      .where(and(eq(groupMembers.groupId, g.id), isNull(people.deletedAt)))
      .orderBy(asc(people.firstName));
    const meetings = await tx
      .select({ date: attendance.date, present: count() })
      .from(attendance)
      .where(and(eq(attendance.groupId, g.id), eq(attendance.organizationId, ctx.orgId)))
      .groupBy(attendance.date)
      .orderBy(desc(attendance.date))
      .limit(8);
    const leaders = await tx
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(inArray(users.id, [g.leaderId, g.assistantLeaderId].filter(Boolean) as string[]));
    return {
      group: g,
      leaderName: leaders.find((l) => l.id === g.leaderId)?.name ?? null,
      assistantName: leaders.find((l) => l.id === g.assistantLeaderId)?.name ?? null,
      members,
      meetings,
      canLead: canLead(ctx, g),
      canChangeLeaders: oversees(ctx, g.kind),
    };
  });
}

export const groupInput = z.object({
  name: z.string().trim().min(2, "Name the group").max(80),
  description: z.string().trim().max(1000).nullish(),
  category: z.string().trim().max(40).nullish(),
  kind: z.enum(GROUP_KINDS).default("small_group"),
  leaderId: z.uuid().nullish().or(z.literal("").transform(() => null)),
  assistantLeaderId: z.uuid().nullish().or(z.literal("").transform(() => null)),
  meetingDay: z.string().trim().max(20).nullish(),
  meetingTime: z.string().trim().max(20).nullish(),
  location: z.string().trim().max(200).nullish(),
  isActive: z.boolean().default(true),
});

export async function saveGroup(ctx: Ctx, id: string | null, raw: z.input<typeof groupInput>) {
  const input = groupInput.parse(raw);
  return ctx.run(async (tx) => {
    await assertTeamMember(tx, ctx.orgId, input.leaderId);
    await assertTeamMember(tx, ctx.orgId, input.assistantLeaderId);
    if (id) {
      const g = await loadGroup(tx, ctx, id);
      if (!canLead(ctx, g)) throw new ForbiddenError();
      // Only overseers of the group's kind may change who leads it, or what kind of group it is.
      if (!oversees(ctx, g.kind) && (input.leaderId !== g.leaderId || input.assistantLeaderId !== g.assistantLeaderId)) {
        throw new ForbiddenError("Only group administrators can change a group's leaders.");
      }
      if (input.kind !== g.kind && !(oversees(ctx, g.kind) && oversees(ctx, input.kind))) {
        throw new ForbiddenError("You can't change what kind of group this is.");
      }
      await tx.update(groups).set(input).where(eq(groups.id, g.id));
      return g.id;
    }
    ctx.require("groups.create");
    // Superintendents and coordinators create groups of their own kind only.
    if (!ctx.can("groups.manage") && input.kind !== "small_group" && !oversees(ctx, input.kind)) throw new ForbiddenError("You can't create that kind of group.");
    const [g] = await tx
      .insert(groups)
      .values({ ...input, leaderId: input.leaderId ?? (oversees(ctx, input.kind) ? null : ctx.userId), organizationId: ctx.orgId })
      .returning({ id: groups.id });
    await audit(tx, ctx, { action: "group.created", summary: `Created group "${input.name}"`, resourceType: "group", resourceId: g!.id });
    return g!.id;
  });
}

export async function addGroupMembers(ctx: Ctx, groupId: string, personIds: string[]) {
  return ctx.run(async (tx) => {
    const g = await loadGroup(tx, ctx, groupId);
    // Adding people requires directory access, so leaders can't probe for people by id.
    if (!canLead(ctx, g) || !ctx.can("people.view")) throw new ForbiddenError();
    const ids = [...new Set(personIds)].filter((v) => z.uuid().safeParse(v).success);
    if (ids.length === 0) throw new ValidationError("Choose someone to add.");
    const valid = await tx
      .select({ id: people.id })
      .from(people)
      .where(and(eq(people.organizationId, ctx.orgId), inArray(people.id, ids), isNull(people.deletedAt)));
    if (valid.length === 0) throw new NotFoundError("We couldn't find those people.");
    if ((PLACEMENT_KINDS as readonly string[]).includes(g.kind)) {
      // One Sunday school class and one house fellowship per person: adding someone here moves them.
      const others = tx.select({ id: groups.id }).from(groups).where(and(eq(groups.organizationId, ctx.orgId), eq(groups.kind, g.kind), sql`${groups.id} <> ${g.id}`));
      await tx.delete(groupMembers).where(and(inArray(groupMembers.personId, valid.map((v) => v.id)), inArray(groupMembers.groupId, others)));
    }
    await tx
      .insert(groupMembers)
      .values(valid.map((v) => ({ organizationId: ctx.orgId, groupId: g.id, personId: v.id })))
      .onConflictDoNothing();
    for (const v of valid) {
      await recordActivity(tx, ctx, {
        personId: v.id,
        type: "group.joined",
        summary: `Joined ${g.name}`,
        permission: "people.view",
        resourceType: "group",
        resourceId: g.id,
      });
    }
    return valid.length;
  });
}

export async function removeGroupMember(ctx: Ctx, groupId: string, personId: string) {
  await ctx.run(async (tx) => {
    const g = await loadGroup(tx, ctx, groupId);
    if (!canLead(ctx, g)) throw new ForbiddenError();
    await tx.delete(groupMembers).where(and(eq(groupMembers.groupId, g.id), eq(groupMembers.personId, personId)));
  });
}

export async function recordGroupAttendance(ctx: Ctx, groupId: string, date: string, presentIds: string[]) {
  if (Number.isNaN(Date.parse(date))) throw new ValidationError("Choose a valid date.");
  return ctx.run(async (tx) => {
    const g = await loadGroup(tx, ctx, groupId);
    if (!canLead(ctx, g)) throw new ForbiddenError();
    return writeGroupAttendance(ctx, tx, g, date, presentIds);
  });
}

/** Replaces who came to one meeting (members only), with timeline entries. The caller checks access. */
export async function writeGroupAttendance(ctx: Ctx, tx: Tx, g: { id: string; name: string }, date: string, presentIds: string[]) {
  const members = await tx.select({ id: groupMembers.personId }).from(groupMembers).where(eq(groupMembers.groupId, g.id));
  const memberSet = new Set(members.map((m) => m.id));
  const present = presentIds.filter((p) => memberSet.has(p));
  // Re-recording a meeting replaces it — including the timeline entries it created.
  const meetingAt = new Date(`${date}T18:00:00Z`);
  await tx.delete(attendance).where(and(eq(attendance.groupId, g.id), eq(attendance.date, date)));
  await tx
    .delete(activities)
    .where(
      and(
        eq(activities.organizationId, ctx.orgId),
        eq(activities.type, "group.attended"),
        eq(activities.resourceId, g.id),
        eq(activities.occurredAt, meetingAt),
      ),
    );
  const n = await recordAttendance(ctx, { personIds: present, date, kind: "group", groupId: g.id }, tx);
  for (const pid of present.slice(0, 200)) {
    await recordActivity(tx, ctx, {
      personId: pid,
      type: "group.attended",
      summary: `Attended ${g.name}`,
      permission: "people.view",
      resourceType: "group",
      resourceId: g.id,
      occurredAt: meetingAt,
    });
  }
  return n;
}

export async function groupParticipation(ctx: Ctx) {
  const v = groupVisibility(ctx);
  if (!v) return null;
  return ctx.run(async (tx) => {
    const [g] = await tx.select({ n: count() }).from(groups).where(and(v, eq(groups.isActive, true)));
    const [m] = await tx
      .select({ n: sql<number>`count(distinct ${groupMembers.personId})::int` })
      .from(groupMembers)
      .innerJoin(groups, eq(groups.id, groupMembers.groupId))
      .where(v);
    return { groups: g?.n ?? 0, people: m?.n ?? 0 };
  });
}

/* ─────────────────────────── Placement ─────────────────────────── */

const KIND_LABEL: Record<PlacementKind, string> = { sunday_school: "Sunday school class", house_fellowship: "house fellowship" };

/** The Sunday school class and house fellowship someone is in (only kinds the viewer can see). */
export async function placementsFor(ctx: Ctx, tx: Tx, personId: string) {
  const v = groupVisibility(ctx);
  const rows = await tx
    .select({ id: groups.id, name: groups.name, kind: groups.kind, leaderId: groups.leaderId })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.personId, personId), eq(groups.organizationId, ctx.orgId), isNull(groups.deletedAt), inArray(groups.kind, [...PLACEMENT_KINDS])));
  return {
    sunday_school: rows.find((r) => r.kind === "sunday_school") ?? null,
    house_fellowship: rows.find((r) => r.kind === "house_fellowship") ?? null,
    visible: !!v,
  };
}

/** Active groups of a kind, with leader and size, for pickers. */
export async function groupOptions(ctx: Ctx, tx: Tx, kind: PlacementKind) {
  return tx
    .select({
      id: groups.id,
      name: groups.name,
      location: groups.location,
      leaderName: users.name,
      members: sql<number>`(select count(*)::int from ${groupMembers} where ${q(groupMembers.groupId)} = ${q(groups.id)})`,
    })
    .from(groups)
    .leftJoin(users, eq(users.id, groups.leaderId))
    .where(and(eq(groups.organizationId, ctx.orgId), isNull(groups.deletedAt), eq(groups.isActive, true), eq(groups.kind, kind)))
    .orderBy(asc(groups.name));
}

/** A house fellowship in the same area as the person, matched on their area and the fellowship's name or location. */
export function suggestFellowship<T extends { name: string; location: string | null }>(city: string | null | undefined, options: T[]): T | null {
  const area = city?.trim().toLowerCase();
  if (!area || area.length < 3) return null;
  return options.find((o) => `${o.name} ${o.location ?? ""}`.toLowerCase().includes(area)) ?? null;
}

/**
 * Puts someone in a Sunday school class or house fellowship, taking them out of any other
 * group of the same kind. groupId null takes them out. Needs oversight of that kind.
 */
export async function placePerson(ctx: Ctx, personId: string, kind: PlacementKind, groupId: string | null, existingTx?: Tx) {
  if (!oversees(ctx, kind) || !ctx.can("people.view")) throw new ForbiddenError();
  if (!z.uuid().safeParse(personId).success) throw new NotFoundError("We couldn't find that person.");
  const exec = async (tx: Tx) => {
    const [person] = await tx
      .select({ id: people.id })
      .from(people)
      .where(and(eq(people.id, personId), eq(people.organizationId, ctx.orgId), isNull(people.deletedAt)))
      .limit(1);
    if (!person) throw new NotFoundError("We couldn't find that person.");
    let target: { id: string; name: string } | undefined;
    if (groupId) {
      if (!z.uuid().safeParse(groupId).success) throw new NotFoundError("We couldn't find that group.");
      [target] = await tx
        .select({ id: groups.id, name: groups.name })
        .from(groups)
        .where(and(eq(groups.id, groupId), eq(groups.organizationId, ctx.orgId), eq(groups.kind, kind), isNull(groups.deletedAt)))
        .limit(1);
      if (!target) throw new NotFoundError(`We couldn't find that ${KIND_LABEL[kind]}.`);
    }
    const sameKind = tx
      .select({ id: groups.id })
      .from(groups)
      .where(and(eq(groups.organizationId, ctx.orgId), eq(groups.kind, kind), target ? sql`${groups.id} <> ${target.id}` : undefined));
    await tx.delete(groupMembers).where(and(eq(groupMembers.personId, person.id), inArray(groupMembers.groupId, sameKind)));
    if (target) {
      const added = await tx
        .insert(groupMembers)
        .values({ organizationId: ctx.orgId, groupId: target.id, personId: person.id })
        .onConflictDoNothing()
        .returning({ personId: groupMembers.personId });
      if (added.length) {
        await recordActivity(tx, ctx, { personId: person.id, type: "group.joined", summary: `Joined ${target.name}`, permission: "people.view", resourceType: "group", resourceId: target.id });
      }
    }
  };
  return existingTx ? exec(existingTx) : ctx.run(exec);
}

/** Places several people in one group (or takes them out, with null). */
export async function placeMany(ctx: Ctx, personIds: string[], kind: PlacementKind, groupId: string | null) {
  const ids = [...new Set(personIds)].filter((v) => z.uuid().safeParse(v).success).slice(0, 300);
  if (ids.length === 0) throw new ValidationError("Choose at least one person.");
  await ctx.run(async (tx) => {
    for (const id of ids) await placePerson(ctx, id, kind, groupId, tx);
  });
  return ids.length;
}

export type PlacementRow = {
  personId: string;
  firstName: string;
  lastName: string;
  status: string;
  city: string | null;
  sundaySchoolId: string | null;
  houseFellowshipId: string | null;
};

/**
 * Members and regular attenders with their Sunday school class and house fellowship,
 * for the Placement page. `missing` narrows to people not yet placed in that kind.
 */
export async function placementList(ctx: Ctx, opts: { missing?: PlacementKind | "any"; q?: string } = {}) {
  const kinds = overseenKinds(ctx).filter((k): k is PlacementKind => k !== "small_group");
  if (kinds.length === 0 || !ctx.can("people.view")) throw new ForbiddenError();
  return ctx.run(async (tx) => {
    const inKind = (kind: PlacementKind) =>
      sql<string | null>`(select gm.group_id from ${groupMembers} gm join ${groups} g on g.id = gm.group_id where gm.person_id = ${q(people.id)} and g.kind = ${kind} and g.deleted_at is null limit 1)`;
    const ss = inKind("sunday_school");
    const hf = inKind("house_fellowship");
    const missing =
      opts.missing === "sunday_school" ? sql`${ss} is null` : opts.missing === "house_fellowship" ? sql`${hf} is null` : opts.missing === "any" ? sql`(${ss} is null or ${hf} is null)` : undefined;
    const rows: PlacementRow[] = await tx
      .select({
        personId: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        status: people.status,
        city: people.city,
        sundaySchoolId: ss,
        houseFellowshipId: hf,
      })
      .from(people)
      .where(
        and(
          eq(people.organizationId, ctx.orgId),
          isNull(people.deletedAt),
          inArray(people.status, ["member", "regular"]),
          missing,
          opts.q ? sql`lower(${people.firstName} || ' ' || ${people.lastName}) like ${`%${opts.q.toLowerCase().slice(0, 80)}%`}` : undefined,
        ),
      )
      .orderBy(asc(people.firstName), asc(people.lastName))
      .limit(500);
    const [totals] = await tx
      .select({
        people: count(),
        noSundaySchool: sql<number>`count(*) filter (where ${ss} is null)::int`,
        noFellowship: sql<number>`count(*) filter (where ${hf} is null)::int`,
      })
      .from(people)
      .where(and(eq(people.organizationId, ctx.orgId), isNull(people.deletedAt), inArray(people.status, ["member", "regular"])));
    const options = {
      sunday_school: kinds.includes("sunday_school") ? await groupOptions(ctx, tx, "sunday_school") : [],
      house_fellowship: kinds.includes("house_fellowship") ? await groupOptions(ctx, tx, "house_fellowship") : [],
    };
    return { rows, totals: totals ?? { people: 0, noSundaySchool: 0, noFellowship: 0 }, options, kinds };
  });
}

/** Counts for the overview: members not yet in a Sunday school class / house fellowship. */
export async function unplacedCounts(ctx: Ctx) {
  const kinds = overseenKinds(ctx);
  if (!kinds.includes("sunday_school") && !kinds.includes("house_fellowship")) return null;
  return ctx.run(async (tx) => {
    const none = (kind: PlacementKind) =>
      sql<number>`count(*) filter (where not exists (select 1 from ${groupMembers} gm join ${groups} g on g.id = gm.group_id where gm.person_id = ${q(people.id)} and g.kind = ${kind} and g.deleted_at is null))::int`;
    const [r] = await tx
      .select({ sundaySchool: none("sunday_school"), fellowship: none("house_fellowship") })
      .from(people)
      .where(and(eq(people.organizationId, ctx.orgId), isNull(people.deletedAt), inArray(people.status, ["member", "regular"])));
    return { sundaySchool: kinds.includes("sunday_school") ? (r?.sundaySchool ?? 0) : 0, fellowship: kinds.includes("house_fellowship") ? (r?.fellowship ?? 0) : 0 };
  });
}

/** Group choices for each placement kind this person may change (absent when they can't). */
export async function placementOptions(ctx: Ctx): Promise<Partial<Record<PlacementKind, { id: string; name: string; location: string | null }[]>>> {
  if (!ctx.can("people.view")) return {};
  const kinds = PLACEMENT_KINDS.filter((k) => oversees(ctx, k));
  if (kinds.length === 0) return {};
  return ctx.run(async (tx) => {
    const out: Partial<Record<PlacementKind, { id: string; name: string; location: string | null }[]>> = {};
    for (const k of kinds) out[k] = await groupOptions(ctx, tx, k);
    return out;
  });
}
