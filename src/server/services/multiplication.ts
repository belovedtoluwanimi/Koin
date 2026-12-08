import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { addDays } from "@/lib/dates";
import type { Ctx } from "@/server/authz/context";
import { activities, groupMembers, groupReports, groups, people, users } from "@/server/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { audit } from "./audit";
import { churchCalendar } from "./calendar";
import { overseenKinds } from "./groups";
import { assertTeamMember } from "./people";

/**
 * Cell multiplication: house fellowships and small groups that have grown big enough to become two.
 * A group is "ready" when its recent meetings average MULTIPLY_AT or more, and "getting close" from
 * NEARLY_AT while it's still growing. Each suggestion comes with a plan the overseer can change:
 * who leads the new group (the assistant, if there is one) and which members go with it, split
 * by the area they live in so both groups stay close to home.
 */

export const MULTIPLY_AT = 12;
export const NEARLY_AT = 10;
/** Meetings looked at, and the fewest needed before suggesting anything. */
const RECENT_MEETINGS = 6;
const MIN_MEETINGS = 3;
const LOOKBACK_DAYS = 84;
const MULTIPLY_KINDS = ["house_fellowship", "small_group"] as const;

export type SplitMember = { personId: string; name: string; area: string | null; goes: boolean };

export type MultiplySuggestion = {
  groupId: string;
  name: string;
  kind: string;
  location: string | null;
  meetingDay: string | null;
  meetingTime: string | null;
  leaderName: string | null;
  assistantId: string | null;
  assistantName: string | null;
  stage: "ready" | "soon";
  average: number;
  /** Change in average between the older and newer half of recent meetings (people per meeting). */
  trend: number;
  meetings: number;
  members: number;
  visitors: number;
  reasons: string[];
  /** The proposed new group. */
  plan: { name: string; area: string | null; members: SplitMember[] };
};

const round1 = (n: number) => Math.round(n * 10) / 10;
const areaOf = (city: string | null) => {
  const a = city?.trim().replace(/\s+/g, " ");
  return a && a.length >= 2 ? a : null;
};

/**
 * Which members go with the new group. With people in two or more areas, whole areas move (largest
 * first) until about half have gone, so neighbours stay together. Otherwise nobody is pre-chosen.
 */
export function proposeSplit(members: { personId: string; name: string; city: string | null }[]): { area: string | null; members: SplitMember[] } {
  const byArea = new Map<string, { label: string; ids: string[] }>();
  for (const m of members) {
    const a = areaOf(m.city);
    if (!a) continue;
    const key = a.toLowerCase();
    const entry = byArea.get(key) ?? { label: a, ids: [] };
    entry.ids.push(m.personId);
    byArea.set(key, entry);
  }
  const going = new Set<string>();
  const areas: string[] = [];
  if (byArea.size >= 2) {
    const half = members.length / 2;
    // Leave the biggest area with the existing group; fill the new group from the rest.
    const [, ...rest] = [...byArea.values()].sort((a, b) => b.ids.length - a.ids.length || a.label.localeCompare(b.label));
    for (const area of rest) {
      if (going.size + area.ids.length > half && going.size > 0) continue;
      area.ids.forEach((id) => going.add(id));
      areas.push(area.label);
      if (going.size >= half - 1) break;
    }
  }
  return {
    area: areas.length ? areas.join(" & ") : null,
    members: members.map((m) => ({ personId: m.personId, name: m.name, area: areaOf(m.city), goes: going.has(m.personId) })).sort((a, b) => Number(b.goes) - Number(a.goes) || a.name.localeCompare(b.name)),
  };
}

/** Groups of the kinds this person oversees that are ready (or nearly ready) to multiply. */
export async function multiplySuggestions(ctx: Ctx): Promise<MultiplySuggestion[]> {
  const kinds = overseenKinds(ctx).filter((k): k is (typeof MULTIPLY_KINDS)[number] => (MULTIPLY_KINDS as readonly string[]).includes(k));
  if (!kinds.length || !ctx.can("people.view")) return [];
  return ctx.run(async (tx) => {
    const { timezone } = await churchCalendar(tx, ctx.orgId);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());
    const since = addDays(today, -LOOKBACK_DAYS);
    const leader = alias(users, "leader");
    const assistant = alias(users, "assistant");
    const list = await tx
      .select({
        id: groups.id,
        name: groups.name,
        kind: groups.kind,
        location: groups.location,
        meetingDay: groups.meetingDay,
        meetingTime: groups.meetingTime,
        leaderName: leader.name,
        assistantId: groups.assistantLeaderId,
        assistantName: assistant.name,
      })
      .from(groups)
      .leftJoin(leader, eq(leader.id, groups.leaderId))
      .leftJoin(assistant, eq(assistant.id, groups.assistantLeaderId))
      .where(and(eq(groups.organizationId, ctx.orgId), isNull(groups.deletedAt), eq(groups.isActive, true), inArray(groups.kind, kinds)))
      .orderBy(asc(groups.name));
    if (!list.length) return [];
    const ids = list.map((g) => g.id);
    const reports = await tx
      .select({ groupId: groupReports.groupId, date: groupReports.meetingDate, present: groupReports.present, visitors: sql<number>`jsonb_array_length(${groupReports.visitors})::int` })
      .from(groupReports)
      .where(and(inArray(groupReports.groupId, ids), eq(groupReports.met, true), gte(groupReports.meetingDate, since)))
      .orderBy(desc(groupReports.meetingDate));
    const members = await tx
      .select({ groupId: groupMembers.groupId, personId: people.id, firstName: people.firstName, lastName: people.lastName, city: people.city })
      .from(groupMembers)
      .innerJoin(people, eq(people.id, groupMembers.personId))
      .where(and(inArray(groupMembers.groupId, ids), isNull(people.deletedAt)));

    const out: MultiplySuggestion[] = [];
    for (const g of list) {
      const recent = reports.filter((r) => r.groupId === g.id).slice(0, RECENT_MEETINGS);
      if (recent.length < MIN_MEETINGS) continue;
      const average = round1(recent.reduce((s, r) => s + r.present, 0) / recent.length);
      const half = Math.floor(recent.length / 2);
      const newer = recent.slice(0, half);
      const older = recent.slice(recent.length - half);
      const mean = (xs: typeof recent) => xs.reduce((s, r) => s + r.present, 0) / xs.length;
      const trend = round1(mean(newer) - mean(older));
      const stage = average >= MULTIPLY_AT ? "ready" : average >= NEARLY_AT && trend >= 0 ? "soon" : null;
      if (!stage) continue;
      const mine = members.filter((m) => m.groupId === g.id).map((m) => ({ personId: m.personId, name: `${m.firstName} ${m.lastName}`.trim(), city: m.city }));
      const visitors = recent.reduce((s, r) => s + r.visitors, 0);
      const reasons = [`About ${Math.round(average)} people at each of the last ${recent.length} meetings`];
      if (trend > 0.5) reasons.push(`Growing: up about ${Math.round(trend)} a meeting`);
      if (visitors) reasons.push(`${visitors} ${visitors === 1 ? "visitor" : "visitors"} recently`);
      reasons.push(g.assistantName ? `${g.assistantName} assists, and could lead the new group` : "No assistant leader yet: choose who will lead the new group");
      const split = proposeSplit(mine);
      out.push({
        groupId: g.id,
        name: g.name,
        kind: g.kind,
        location: g.location,
        meetingDay: g.meetingDay,
        meetingTime: g.meetingTime,
        leaderName: g.leaderName,
        assistantId: g.assistantId,
        assistantName: g.assistantName,
        stage,
        average,
        trend,
        meetings: recent.length,
        members: mine.length,
        visitors,
        reasons,
        plan: { name: split.area ? `${g.name} (${split.area})` : `${g.name} 2`, area: split.area, members: split.members },
      });
    }
    return out.sort((a, b) => Number(b.stage === "ready") - Number(a.stage === "ready") || b.average - a.average);
  });
}

export const multiplyInput = z.object({
  name: z.string().trim().min(2, "Name the new group").max(80),
  leaderId: z.uuid("Choose who will lead the new group"),
  meetingDay: z.string().trim().max(20).nullish(),
  meetingTime: z.string().trim().max(20).nullish(),
  location: z.string().trim().max(200).nullish(),
  personIds: z.array(z.uuid()).max(500),
});

/**
 * Starts the new group: same kind as the old one, led by the chosen leader, and moves the chosen
 * members across. If the new leader was the old group's assistant, the old group no longer has one.
 */
export async function multiplyGroup(ctx: Ctx, groupId: string, raw: z.input<typeof multiplyInput>) {
  const input = multiplyInput.parse(raw);
  if (!z.uuid().safeParse(groupId).success) throw new NotFoundError("We couldn't find that group.");
  return ctx.run(async (tx) => {
    const [g] = await tx
      .select()
      .from(groups)
      .where(and(eq(groups.id, groupId), eq(groups.organizationId, ctx.orgId), isNull(groups.deletedAt)))
      .limit(1);
    if (!g) throw new NotFoundError("We couldn't find that group.");
    if (!(MULTIPLY_KINDS as readonly string[]).includes(g.kind) || !overseenKinds(ctx).includes(g.kind as never) || !ctx.can("people.view") || !(ctx.can("groups.create") || ctx.can("groups.manage"))) throw new ForbiddenError();
    await assertTeamMember(tx, ctx.orgId, input.leaderId);
    const ids = [...new Set(input.personIds)];
    const current = ids.length
      ? await tx
          .select({ personId: groupMembers.personId })
          .from(groupMembers)
          .where(and(eq(groupMembers.groupId, g.id), inArray(groupMembers.personId, ids)))
      : [];
    if (current.length !== ids.length) throw new ValidationError("Some of those people aren't in this group any more. Reload and try again.");
    const [created] = await tx
      .insert(groups)
      .values({
        organizationId: ctx.orgId,
        name: input.name,
        kind: g.kind,
        category: g.category,
        leaderId: input.leaderId,
        meetingDay: input.meetingDay || g.meetingDay,
        meetingTime: input.meetingTime || g.meetingTime,
        location: input.location || null,
        description: `Started from ${g.name}.`,
      })
      .returning({ id: groups.id });
    const newId = created!.id;
    if (g.assistantLeaderId === input.leaderId) await tx.update(groups).set({ assistantLeaderId: null }).where(eq(groups.id, g.id));
    if (ids.length) {
      await tx.delete(groupMembers).where(and(eq(groupMembers.groupId, g.id), inArray(groupMembers.personId, ids)));
      await tx.insert(groupMembers).values(ids.map((personId) => ({ organizationId: ctx.orgId, groupId: newId, personId })));
      await tx.insert(activities).values(
        ids.map((personId) => ({
          organizationId: ctx.orgId,
          personId,
          actorId: ctx.userId,
          type: "group.joined",
          summary: `Moved to ${input.name}, a new group started from ${g.name}`,
          permission: "people.view",
          resourceType: "group",
          resourceId: newId,
        })),
      );
    }
    await audit(tx, ctx, {
      action: "group.multiplied",
      summary: `Started "${input.name}" from "${g.name}" with ${ids.length} ${ids.length === 1 ? "member" : "members"}`,
      resourceType: "group",
      resourceId: newId,
      metadata: { from: g.id, moved: ids.length },
    });
    return newId;
  });
}
