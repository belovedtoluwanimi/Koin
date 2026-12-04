import "server-only";
import { and, asc, count, desc, eq, gt, inArray, isNull, lt, ne, notExists, or, sql } from "drizzle-orm";
import type { Ctx } from "@/server/authz/context";
import { q } from "@/server/db/sql";
import {
  attendance,
  careCases,
  discipleshipParticipants,
  followUpStages,
  followUpTasks,
  followUps,
  groupMembers,
  groups,
  organizationSettings,
  people,
  prayerRequests,
} from "@/server/db/schema";
import { sundayAbsentees } from "./attendance";
import { careVisibility } from "./care";
import { groupVisibility } from "./groups";
import { prayerVisibility } from "./prayer";

/**
 * The attention engine surfaces people who may need a human touch.
 * Language is deliberately gentle — it assists pastoral judgment, it never
 * labels anyone's spiritual state.
 */
export type AttentionItem = {
  key: string;
  module: "followup" | "care" | "prayer" | "people" | "discipleship" | "groups";
  tone: "urgent" | "soon" | "gentle";
  title: string;
  detail: string;
  href: string;
  count: number;
  people: { id: string; name: string }[];
};

const name = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`.trim();

export async function getAttention(ctx: Ctx): Promise<AttentionItem[]> {
  return ctx.run(async (tx) => {
    const [settings] = await tx.select().from(organizationSettings).where(eq(organizationSettings.organizationId, ctx.orgId));
    const dueHours = settings?.followUpDueHours ?? 48;
    const absenceWeeks = settings?.absenceThresholdWeeks ?? 3;
    const items: AttentionItem[] = [];
    const now = new Date();

    if (ctx.can("followup.view")) {
      const overdueWhere = and(
        eq(followUpTasks.organizationId, ctx.orgId),
        eq(followUpTasks.status, "pending"),
        lt(followUpTasks.dueAt, now),
        isNull(people.deletedAt),
      );
      const [overdueCount] = await tx
        .select({ n: count() })
        .from(followUpTasks)
        .innerJoin(people, eq(people.id, followUpTasks.personId))
        .where(overdueWhere);
      if (overdueCount && overdueCount.n > 0) {
        const sample = await tx
          .select({ id: people.id, firstName: people.firstName, lastName: people.lastName })
          .from(followUpTasks)
          .innerJoin(people, eq(people.id, followUpTasks.personId))
          .where(overdueWhere)
          .orderBy(asc(followUpTasks.dueAt))
          .limit(4);
        items.push({
          key: "followup.overdue",
          module: "followup",
          tone: "urgent",
          title: `${overdueCount.n} overdue follow-up${overdueCount.n === 1 ? "" : "s"}`,
          detail: "These people are waiting to hear from someone.",
          href: "/follow-up?view=tasks&scope=overdue",
          count: overdueCount.n,
          people: sample.map((p) => ({ id: p.id, name: name(p) })),
        });
      }

      const uncontactedWhere = and(
        eq(followUps.organizationId, ctx.orgId),
        eq(followUps.status, "active"),
        isNull(followUps.lastContactAt),
        eq(followUps.wantsContact, true),
        lt(followUps.createdAt, new Date(now.getTime() - dueHours * 3600_000)),
        lt(followUpStages.position, 2),
        isNull(people.deletedAt),
      );
      const uncontacted = await tx
        .select({ id: people.id, firstName: people.firstName, lastName: people.lastName })
        .from(followUps)
        .innerJoin(people, eq(people.id, followUps.personId))
        .innerJoin(followUpStages, eq(followUpStages.id, followUps.stageId))
        .where(uncontactedWhere)
        .orderBy(asc(followUps.createdAt))
        .limit(50);
      if (uncontacted.length) {
        items.push({
          key: "followup.uncontacted",
          module: "followup",
          tone: "urgent",
          title: `${uncontacted.length}${uncontacted.length === 50 ? "+" : ""} new visitor${uncontacted.length === 1 ? " hasn't" : "s haven't"} been contacted`,
          detail: `First visits more than ${dueHours} hours ago with no recorded contact yet.`,
          href: "/follow-up",
          count: uncontacted.length,
          people: uncontacted.slice(0, 4).map((p) => ({ id: p.id, name: name(p) })),
        });
      }
    }

    const careV = careVisibility(ctx);
    if (careV) {
      const rows = await tx
        .select({ id: careCases.id, priority: careCases.priority, personId: people.id, firstName: people.firstName, lastName: people.lastName })
        .from(careCases)
        .innerJoin(people, eq(people.id, careCases.personId))
        .where(
          and(
            careV,
            isNull(careCases.deletedAt),
            ne(careCases.status, "resolved"),
            or(isNull(careCases.assignedToId), lt(careCases.nextActionAt, now), and(eq(careCases.priority, "urgent"), eq(careCases.status, "open"))),
          ),
        )
        .orderBy(sql`case ${careCases.priority} when 'urgent' then 0 when 'high' then 1 else 2 end`)
        .limit(50);
      if (rows.length) {
        items.push({
          key: "care.action",
          module: "care",
          tone: rows.some((r) => r.priority === "urgent") ? "urgent" : "soon",
          title: `${rows.length} care case${rows.length === 1 ? "" : "s"} requiring action`,
          detail: "Unassigned, urgent, or past their planned next step.",
          href: "/care",
          count: rows.length,
          people: rows.slice(0, 4).map((p) => ({ id: p.personId, name: name(p) })),
        });
      }
    }

    if (ctx.can("prayer.assign") || ctx.can("prayer.manage")) {
      const [n] = await tx
        .select({ n: count() })
        .from(prayerRequests)
        .where(and(prayerVisibility(ctx), eq(prayerRequests.status, "new")));
      if (n && n.n > 0) {
        items.push({
          key: "prayer.unassigned",
          module: "prayer",
          tone: "soon",
          title: `${n.n} prayer request${n.n === 1 ? "" : "s"} awaiting assignment`,
          detail: "Someone shared something on their heart. Make sure it's carried.",
          href: "/prayer?filter=new",
          count: n.n,
          people: [],
        });
      }
    }

    if (ctx.can("discipleship.view")) {
      const ready = await tx
        .select({ id: people.id, firstName: people.firstName, lastName: people.lastName })
        .from(people)
        .where(
          and(
            eq(people.organizationId, ctx.orgId),
            isNull(people.deletedAt),
            gt(people.faithDecisionAt, sql`current_date - 120`),
            notExists(
              tx
                .select({ one: sql`1` })
                .from(discipleshipParticipants)
                .where(sql`${q(discipleshipParticipants.personId)} = ${q(people.id)}`),
            ),
          ),
        )
        .orderBy(desc(people.faithDecisionAt))
        .limit(50);
      if (ready.length) {
        items.push({
          key: "discipleship.ready",
          module: "discipleship",
          tone: "soon",
          title: `${ready.length} new believer${ready.length === 1 ? " is" : "s are"} ready for discipleship`,
          detail: "Recent faith decisions who haven't started a pathway yet.",
          href: "/discipleship",
          count: ready.length,
          people: ready.slice(0, 4).map((p) => ({ id: p.id, name: name(p) })),
        });
      }
      const [{ stall }] = (await tx
        .select({ stall: organizationSettings.discipleshipStallDays })
        .from(organizationSettings)
        .where(eq(organizationSettings.organizationId, ctx.orgId))) as [{ stall: number }];
      const [behind] = await tx
        .select({ n: count() })
        .from(discipleshipParticipants)
        .where(
          and(
            eq(discipleshipParticipants.organizationId, ctx.orgId),
            eq(discipleshipParticipants.status, "active"),
            lt(sql`coalesce(${discipleshipParticipants.lastProgressAt}, ${discipleshipParticipants.startedAt})`, sql`now() - make_interval(days => ${stall})`),
          ),
        );
      if (behind && behind.n > 0) {
        items.push({
          key: "discipleship.behind",
          module: "discipleship",
          tone: "gentle",
          title: `${behind.n} participant${behind.n === 1 ? " hasn't" : "s haven't"} recorded progress lately`,
          detail: `No step completed in ${stall} days. A mentor check-in may help.`,
          href: "/discipleship",
          count: behind.n,
          people: [],
        });
      }
    }

    if (ctx.can("people.view")) {
      const lastSeen = sql<string>`max(${attendance.date})`;
      const absent = await tx
        .select({ id: people.id, firstName: people.firstName, lastName: people.lastName, lastSeen })
        .from(people)
        .innerJoin(attendance, eq(attendance.personId, people.id))
        .where(and(eq(people.organizationId, ctx.orgId), isNull(people.deletedAt), inArray(people.status, ["member", "regular"])))
        .groupBy(people.id)
        .having(
          and(
            lt(lastSeen, sql`current_date - ${absenceWeeks * 7}::int`),
            gt(lastSeen, sql`current_date - 180`),
          ),
        )
        .orderBy(desc(lastSeen))
        .limit(50);
      if (absent.length) {
        items.push({
          key: "people.absent",
          module: "people",
          tone: "gentle",
          title: `${absent.length} ${absent.length === 1 ? "person's" : "people's"} recent engagement has changed`,
          detail: `Not seen in ${absenceWeeks}+ weeks after attending regularly. Consider checking in.`,
          href: "/people?view=attention",
          count: absent.length,
          people: absent.slice(0, 4).map((p) => ({ id: p.id, name: name(p) })),
        });
      }
    }

    if (ctx.can("people.view") && (ctx.can("attendance.view") || ctx.can("attendance.record"))) {
      // Regulars who've missed the last few Sundays at roll-call.
      const { people: missed, threshold } = await sundayAbsentees(ctx, tx, 50);
      if (missed.length) {
        items.push({
          key: "attendance.absent",
          module: "people",
          tone: "gentle",
          title: `${missed.length}${missed.length === 50 ? "+" : ""} regular${missed.length === 1 ? " has" : "s have"} missed the last ${threshold} Sundays`,
          detail: "Usually marked present at roll-call, but not lately. A friendly call may be welcome.",
          href: "/attendance?view=absent",
          count: missed.length,
          people: missed.slice(0, 4).map((p) => ({ id: p.id, name: name(p) })),
        });
      }
    }

    const gv = groupVisibility(ctx);
    if (gv && !ctx.can("groups.manage")) {
      // For group leaders: members of their groups who've drifted from recent meetings.
      const drifting = await tx
        .select({ id: people.id, firstName: people.firstName, lastName: people.lastName, groupName: groups.name })
        .from(groupMembers)
        .innerJoin(groups, eq(groups.id, groupMembers.groupId))
        .innerJoin(people, eq(people.id, groupMembers.personId))
        .where(
          and(
            gv,
            isNull(people.deletedAt),
            lt(groupMembers.joinedAt, sql`now() - interval '28 days'`),
            notExists(
              tx
                .select({ one: sql`1` })
                .from(attendance)
                .where(sql`${q(attendance.personId)} = ${q(people.id)} and ${q(attendance.groupId)} = ${q(groups.id)} and ${q(attendance.date)} > current_date - 28`),
            ),
          ),
        )
        .limit(30);
      if (drifting.length) {
        items.push({
          key: "groups.drifting",
          module: "groups",
          tone: "gentle",
          title: `${drifting.length} group member${drifting.length === 1 ? " may" : "s may"} need a check-in`,
          detail: "Not at a group meeting in the last four weeks.",
          href: "/groups",
          count: drifting.length,
          people: drifting.slice(0, 4).map((p) => ({ id: p.id, name: name(p) })),
        });
      }
    }

    // Members and regulars not yet in a Sunday school class / house fellowship (for those who place people).
    if (ctx.can("people.view")) {
      for (const [kind, perm, what] of [
        ["sunday_school", "groups.sunday_school", "a Sunday school class"],
        ["house_fellowship", "groups.house_fellowship", "a house fellowship"],
      ] as const) {
        if (!ctx.can("groups.manage") && !ctx.can(perm)) continue;
        const unplaced = await tx
          .select({ id: people.id, firstName: people.firstName, lastName: people.lastName })
          .from(people)
          .where(
            and(
              eq(people.organizationId, ctx.orgId),
              isNull(people.deletedAt),
              inArray(people.status, ["member", "regular"]),
              notExists(
                tx
                  .select({ one: sql`1` })
                  .from(groupMembers)
                  .innerJoin(groups, eq(groups.id, groupMembers.groupId))
                  .where(and(eq(groupMembers.personId, people.id), eq(groups.kind, kind), isNull(groups.deletedAt))),
              ),
            ),
          )
          .limit(500);
        if (unplaced.length) {
          items.push({
            key: `placement.${kind}`,
            module: "groups",
            tone: "gentle",
            title: `${unplaced.length}${unplaced.length === 500 ? "+" : ""} member${unplaced.length === 1 ? " isn't" : "s aren't"} in ${what} yet`,
            detail: "Every member should belong somewhere. Place them in one click.",
            href: `/groups/placement?missing=${kind}`,
            count: unplaced.length,
            people: unplaced.slice(0, 4).map((p) => ({ id: p.id, name: name(p) })),
          });
        }
      }
    }

    const order = { urgent: 0, soon: 1, gentle: 2 };
    return items.sort((a, b) => order[a.tone] - order[b.tone]);
  });
}

/** People list for the "engagement changed" view. */
export async function listAbsentPeople(ctx: Ctx) {
  ctx.require("people.view");
  return ctx.run(async (tx) => {
    const [settings] = await tx.select().from(organizationSettings).where(eq(organizationSettings.organizationId, ctx.orgId));
    const weeks = settings?.absenceThresholdWeeks ?? 3;
    const lastSeen = sql<string>`max(${attendance.date})`;
    return tx
      .select({ id: people.id, firstName: people.firstName, lastName: people.lastName, status: people.status, phone: people.phone, lastSeen })
      .from(people)
      .innerJoin(attendance, eq(attendance.personId, people.id))
      .where(and(eq(people.organizationId, ctx.orgId), isNull(people.deletedAt), inArray(people.status, ["member", "regular"])))
      .groupBy(people.id)
      .having(and(lt(lastSeen, sql`current_date - ${weeks * 7}::int`), gt(lastSeen, sql`current_date - 180`)))
      .orderBy(desc(lastSeen))
      .limit(200);
  });
}
