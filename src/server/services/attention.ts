import "server-only";
import { and, asc, count, desc, eq, gt, inArray, isNull, lt, ne, notExists, or, sql } from "drizzle-orm";
import type { Ctx } from "@/server/authz/context";
import { q } from "@/server/db/sql";
import {
  absenceReviews,
  attentionDismissals,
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
import { addDays, zonedToUtc } from "@/lib/dates";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { churchCalendar } from "./calendar";
import { careVisibility } from "./care";
import { stageMilestones } from "./followup";
import { reportGaps } from "./group-reports";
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

async function computeAttention(ctx: Ctx): Promise<AttentionItem[]> {
  return ctx.run(async (tx) => {
    const [settings] = await tx.select().from(organizationSettings).where(eq(organizationSettings.organizationId, ctx.orgId));
    const dueHours = settings?.followUpDueHours ?? 48;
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

      if (ctx.can("followup.assign")) {
        const escalatedWhere = and(
          eq(followUpTasks.organizationId, ctx.orgId),
          eq(followUpTasks.status, "pending"),
          sql`${followUpTasks.escalatedAt} is not null`,
          isNull(people.deletedAt),
        );
        const late = await tx
          .select({ id: people.id, firstName: people.firstName, lastName: people.lastName, n: sql<number>`count(*) over ()::int` })
          .from(followUpTasks)
          .innerJoin(people, eq(people.id, followUpTasks.personId))
          .where(escalatedWhere)
          .orderBy(asc(followUpTasks.dueAt))
          .limit(4);
        const n = late[0]?.n ?? 0;
        if (n > 0) {
          items.push({
            key: "followup.escalated",
            module: "followup",
            tone: "urgent",
            title: `${n} follow-up${n === 1 ? " needs" : "s need"} a leader`,
            detail: `Still not done ${settings?.escalateAfterHours ?? 48} hours after they were due. Reassign them or check in with the team.`,
            href: "/follow-up?view=tasks&scope=escalated",
            count: n,
            people: late.map((p) => ({ id: p.id, name: name(p) })),
          });
        }
      }

      const { contacted: contactedAt } = await stageMilestones(tx, ctx.orgId);
      const uncontactedWhere = and(
        eq(followUps.organizationId, ctx.orgId),
        eq(followUps.status, "active"),
        isNull(followUps.lastContactAt),
        eq(followUps.wantsContact, true),
        lt(followUps.createdAt, new Date(now.getTime() - dueHours * 3600_000)),
        // Not yet at the church's "first contact made" stage, if it marked one.
        contactedAt !== null ? lt(followUpStages.position, contactedAt) : undefined,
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

    // Absence reviews (services/absence.ts): leaders who edit people see every open one; everyone else, their own.
    {
      const all = ctx.can("people.edit");
      const open = await tx
        .select({ id: people.id, firstName: people.firstName, lastName: people.lastName, n: sql<number>`count(*) over ()::int` })
        .from(absenceReviews)
        .innerJoin(people, eq(people.id, absenceReviews.personId))
        .where(
          and(
            eq(absenceReviews.organizationId, ctx.orgId),
            eq(absenceReviews.status, "open"),
            isNull(people.deletedAt),
            all ? undefined : eq(absenceReviews.assignedToId, ctx.userId ?? sql`null`),
          ),
        )
        .orderBy(asc(absenceReviews.lastSeen))
        .limit(4);
      const n = open[0]?.n ?? 0;
      if (n > 0) {
        items.push({
          key: "people.absent",
          module: "people",
          tone: "gentle",
          title: `${n} ${n === 1 ? "person who usually comes hasn't" : "people who usually come haven't"} been seen lately`,
          detail: all ? "Each has a leader and a drafted message to check. A friendly word may be welcome." : "They're yours to reach. KOIN has drafted a message for you to check.",
          href: `/people/absent${all ? "?scope=all" : ""}`,
          count: n,
          people: open.map((p) => ({ id: p.id, name: name(p) })),
        });
      }
    }

    // Weekly group reports (services/group-reports.ts).
    const gaps = await reportGaps(ctx, tx);
    for (const g of gaps.mine) {
      items.push({
        key: `groups.report.${g.id}`,
        module: "groups",
        tone: "soon",
        title: `Send your report for ${g.name}`,
        detail: "Who came, any visitors and prayer points. It takes about two minutes.",
        href: `/groups/${g.id}/report`,
        count: 1,
        people: [],
      });
    }
    if (gaps.late > 0) {
      items.push({
        key: "groups.reports.late",
        module: "groups",
        tone: "gentle",
        title: `${gaps.late} group${gaps.late === 1 ? " hasn't" : "s haven't"} sent this week's report`,
        detail: "Send their leaders a reminder from Weekly reports.",
        href: "/groups/reports",
        count: gaps.late,
        people: [],
      });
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

/* ─────────────────────────── Handled and snoozed ─────────────────────────── */

/** What an item shows: if this changes, a "handled" item comes back. */
export const attentionFingerprint = (i: AttentionItem) => `${i.count}:${i.people.map((p) => p.id).sort().join(",")}`;

export type SetAside = AttentionItem & { mode: "handled" | "snoozed"; until: Date | null };

/** The items for this team member, without the ones they've set aside, and those set aside. */
export async function getAttentionView(ctx: Ctx): Promise<{ items: AttentionItem[]; setAside: SetAside[] }> {
  const all = await computeAttention(ctx);
  if (!ctx.userId) return { items: all, setAside: [] };
  const rows = await ctx.run((tx) =>
    tx
      .select()
      .from(attentionDismissals)
      .where(and(eq(attentionDismissals.organizationId, ctx.orgId), eq(attentionDismissals.userId, ctx.userId!))),
  );
  const now = Date.now();
  const items: AttentionItem[] = [];
  const setAside: SetAside[] = [];
  for (const i of all) {
    const d = rows.find((r) => r.itemKey === i.key);
    const hidden = d && (d.until ? d.until.getTime() > now : d.fingerprint === attentionFingerprint(i));
    if (hidden) setAside.push({ ...i, mode: d.until ? "snoozed" : "handled", until: d.until });
    else items.push(i);
  }
  return { items, setAside };
}

export async function getAttention(ctx: Ctx): Promise<AttentionItem[]> {
  return (await getAttentionView(ctx)).items;
}

export const SNOOZE_DAYS = 7;

/**
 * Sets an item aside for this team member: "handled" until what it shows
 * changes, or "snoozed" until the start of the day a week from now in the
 * church's time zone.
 */
export async function setAttentionAside(ctx: Ctx, key: string, mode: "handled" | "snoozed") {
  if (!ctx.userId) throw new ForbiddenError();
  const item = (await computeAttention(ctx)).find((i) => i.key === key);
  if (!item) throw new NotFoundError("That item has already cleared.");
  await ctx.run(async (tx) => {
    const cal = await churchCalendar(tx, ctx.orgId);
    const until = mode === "snoozed" ? (zonedToUtc(`${addDays(cal.today, SNOOZE_DAYS)}T00:00`, cal.timezone) ?? new Date(Date.now() + SNOOZE_DAYS * 86400_000)) : null;
    const values = { organizationId: ctx.orgId, userId: ctx.userId!, itemKey: key, fingerprint: attentionFingerprint(item), until, createdAt: new Date() };
    await tx
      .insert(attentionDismissals)
      .values(values)
      .onConflictDoUpdate({ target: [attentionDismissals.organizationId, attentionDismissals.userId, attentionDismissals.itemKey], set: { fingerprint: values.fingerprint, until, createdAt: values.createdAt } });
  });
  return item;
}

/** Brings a set-aside item back. */
export async function bringBackAttention(ctx: Ctx, key: string) {
  if (!ctx.userId) throw new ForbiddenError();
  await ctx.run((tx) =>
    tx.delete(attentionDismissals).where(and(eq(attentionDismissals.organizationId, ctx.orgId), eq(attentionDismissals.userId, ctx.userId!), eq(attentionDismissals.itemKey, key))),
  );
}
