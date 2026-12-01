import "server-only";
import { and, count, countDistinct, eq, gte, isNull, lt, sql } from "drizzle-orm";
import type { Ctx } from "@/server/authz/context";
import {
  attendance,
  careCases,
  discipleshipParticipants,
  followUpStages,
  followUpTasks,
  followUps,
  groupMembers,
  people,
  prayerRequests,
} from "@/server/db/schema";
import { careStats, careVisibility } from "./care";
import { prayerVisibility } from "./prayer";

export type Trend = { label: string; value: number }[];
const DAY = 86400_000;

function change(current: number, previous: number) {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 100);
}

/**
 * Church reports. Each section is included only if the viewer can access
 * that module, and is computed with the module's own visibility rules.
 * No composite "health score" — just observable changes that help leaders ask better questions.
 */
export async function reportsOverview(ctx: Ctx, days = 30) {
  ctx.require("reports.view");
  const now = new Date();
  const start = new Date(now.getTime() - days * DAY);
  const prevStart = new Date(start.getTime() - days * DAY);

  const sections = await ctx.run(async (tx) => {
    const out: Record<string, unknown> = {};

    if (ctx.can("followup.view")) {
      const inPeriod = (from: Date, to: Date) => and(eq(followUps.organizationId, ctx.orgId), gte(followUps.createdAt, from), lt(followUps.createdAt, to));
      const [cur] = await tx.select({ n: count() }).from(followUps).where(inPeriod(start, now));
      const [prev] = await tx.select({ n: count() }).from(followUps).where(inPeriod(prevStart, start));
      const [contacted] = await tx
        .select({ n: count() })
        .from(followUps)
        .where(and(inPeriod(start, now), sql`${followUps.lastContactAt} is not null`));
      const reached = async (minPos: number) =>
        (
          await tx
            .select({ n: count() })
            .from(followUps)
            .innerJoin(followUpStages, eq(followUpStages.id, followUps.stageId))
            .where(and(inPeriod(start, now), gte(followUpStages.position, minPos)))
        )[0]?.n ?? 0;
      const [tasksDone] = await tx
        .select({ n: count() })
        .from(followUpTasks)
        .where(and(eq(followUpTasks.organizationId, ctx.orgId), eq(followUpTasks.status, "completed"), gte(followUpTasks.completedAt, start)));
      const weekly = await tx
        .select({ week: sql<string>`to_char(date_trunc('week', ${followUps.visitDate}::timestamp), 'Mon DD')`, n: count() })
        .from(followUps)
        .where(and(eq(followUps.organizationId, ctx.orgId), gte(followUps.visitDate, sql`current_date - 56`)))
        .groupBy(sql`date_trunc('week', ${followUps.visitDate}::timestamp)`)
        .orderBy(sql`date_trunc('week', ${followUps.visitDate}::timestamp)`);
      const total = cur?.n ?? 0;
      const pct = (n: number) => (total ? Math.round((n / total) * 100) : null);
      out.followup = {
        visitors: total,
        visitorsChange: change(total, prev?.n ?? 0),
        completed: tasksDone?.n ?? 0,
        responseRate: pct(contacted?.n ?? 0),
        returnRate: pct(await reached(4)),
        connectionRate: pct(await reached(5)),
        weekly: weekly.map((w) => ({ label: w.week, value: w.n })) as Trend,
      };
    }

    if (ctx.can("discipleship.view")) {
      const base = eq(discipleshipParticipants.organizationId, ctx.orgId);
      const [active] = await tx.select({ n: count() }).from(discipleshipParticipants).where(and(base, eq(discipleshipParticipants.status, "active")));
      const [completed] = await tx
        .select({ n: count() })
        .from(discipleshipParticipants)
        .where(and(base, eq(discipleshipParticipants.status, "completed"), gte(discipleshipParticipants.completedAt, start)));
      const [started] = await tx.select({ n: count() }).from(discipleshipParticipants).where(and(base, gte(discipleshipParticipants.startedAt, start)));
      out.discipleship = { active: active?.n ?? 0, completedInPeriod: completed?.n ?? 0, startedInPeriod: started?.n ?? 0 };
    }

    const careV = careVisibility(ctx);
    if (careV) {
      const [opened] = await tx.select({ n: count() }).from(careCases).where(and(careV, isNull(careCases.deletedAt), gte(careCases.createdAt, start)));
      const [resolved] = await tx.select({ n: count() }).from(careCases).where(and(careV, gte(careCases.resolvedAt, start)));
      out.care = { openedInPeriod: opened?.n ?? 0, resolvedInPeriod: resolved?.n ?? 0 };
    }

    {
      const v = prayerVisibility(ctx);
      const [cur] = await tx.select({ n: count() }).from(prayerRequests).where(and(v, gte(prayerRequests.createdAt, start)));
      const [prev] = await tx.select({ n: count() }).from(prayerRequests).where(and(v, gte(prayerRequests.createdAt, prevStart), lt(prayerRequests.createdAt, start)));
      const [answered] = await tx.select({ n: count() }).from(prayerRequests).where(and(v, gte(prayerRequests.answeredAt, start)));
      const [active] = await tx
        .select({ n: count() })
        .from(prayerRequests)
        .where(and(v, sql`${prayerRequests.status} in ('new','assigned','praying','follow_up')`));
      out.prayer = { newInPeriod: cur?.n ?? 0, change: change(cur?.n ?? 0, prev?.n ?? 0), answeredInPeriod: answered?.n ?? 0, active: active?.n ?? 0 };
    }

    if (ctx.can("people.view")) {
      const base = and(eq(people.organizationId, ctx.orgId), isNull(people.deletedAt));
      const [members] = await tx.select({ n: count() }).from(people).where(and(base, gte(people.joinedAt, sql`${start.toISOString().slice(0, 10)}::date`)));
      const [total] = await tx.select({ n: count() }).from(people).where(and(base, sql`${people.status} in ('member','regular')`));
      const [inGroups] = await tx
        .select({ n: countDistinct(groupMembers.personId) })
        .from(groupMembers)
        .innerJoin(people, eq(people.id, groupMembers.personId))
        .where(and(base, sql`${people.status} in ('member','regular')`));
      const weekly = await tx
        .select({ week: sql<string>`to_char(date_trunc('week', ${attendance.date}::timestamp), 'Mon DD')`, n: countDistinct(attendance.personId) })
        .from(attendance)
        .where(and(eq(attendance.organizationId, ctx.orgId), gte(attendance.date, sql`current_date - 56`)))
        .groupBy(sql`date_trunc('week', ${attendance.date}::timestamp)`)
        .orderBy(sql`date_trunc('week', ${attendance.date}::timestamp)`);
      const series = weekly.map((w) => ({ label: w.week, value: w.n }));
      const last = series.at(-1)?.value ?? 0;
      const prior = series.length > 1 ? series.slice(0, -1).reduce((a, s) => a + s.value, 0) / (series.length - 1) : 0;
      out.people = {
        newMembers: members?.n ?? 0,
        groupParticipation: total?.n ? Math.round(((inGroups?.n ?? 0) / total.n) * 100) : null,
        engaged: series,
        engagementChange: prior ? change(last, Math.round(prior)) : null,
      };
    }
    return out;
  });
  return { days, sections, care: await careStats(ctx) };
}
