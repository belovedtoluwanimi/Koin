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

/**
 * groups.manage → every group. groups.view → only groups the user leads or assists.
 * Shared by lists, detail pages, search and reports.
 */
export function groupVisibility(ctx: Ctx): SQL | undefined {
  const base = and(eq(groups.organizationId, ctx.orgId), isNull(groups.deletedAt));
  if (ctx.can("groups.manage")) return base;
  if (ctx.can("groups.view") && ctx.userId) return and(base, or(eq(groups.leaderId, ctx.userId), eq(groups.assistantLeaderId, ctx.userId)));
  return undefined;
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

async function loadGroup(tx: Tx, ctx: Ctx, id: string) {
  if (!z.uuid().safeParse(id).success) throw new NotFoundError("We couldn't find that group.");
  const [g] = await tx
    .select()
    .from(groups)
    .where(and(eq(groups.id, id), requireGroupAccess(ctx)))
    .limit(1);
  if (!g) throw new NotFoundError("We couldn't find that group.");
  return g;
}

/** Leaders of a group may manage its members and attendance even without groups.manage. */
function canLead(ctx: Ctx, g: { leaderId: string | null; assistantLeaderId: string | null }) {
  return ctx.can("groups.manage") || (!!ctx.userId && (g.leaderId === ctx.userId || g.assistantLeaderId === ctx.userId));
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
    };
  });
}

export const groupInput = z.object({
  name: z.string().trim().min(2, "Name the group").max(80),
  description: z.string().trim().max(1000).nullish(),
  category: z.string().trim().max(40).nullish(),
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
      // Only group managers may change who leads a group.
      if (!ctx.can("groups.manage") && (input.leaderId !== g.leaderId || input.assistantLeaderId !== g.assistantLeaderId)) {
        throw new ForbiddenError("Only group administrators can change a group's leaders.");
      }
      await tx.update(groups).set(input).where(eq(groups.id, g.id));
      return g.id;
    }
    ctx.require("groups.create");
    const [g] = await tx
      .insert(groups)
      .values({ ...input, leaderId: input.leaderId ?? (ctx.can("groups.manage") ? null : ctx.userId), organizationId: ctx.orgId })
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
  });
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
