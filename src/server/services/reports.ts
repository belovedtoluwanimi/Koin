import "server-only";
import { and, count, countDistinct, desc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { monthStart } from "@/lib/dates";
import type { Ctx } from "@/server/authz/context";
import { q } from "@/server/db/sql";
import {
  attendance,
  careCases,
  discipleshipParticipants,
  donations,
  followUpStages,
  followUpTasks,
  followUps,
  groupMembers,
  groups,
  people,
  prayerRequests,
} from "@/server/db/schema";
import { attendanceTrend, type WeekPoint } from "./attendance";
import { churchCalendar } from "./calendar";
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
      const marked = await tx
        .select({ milestone: followUpStages.milestone, name: followUpStages.name, position: followUpStages.position })
        .from(followUpStages)
        .where(and(eq(followUpStages.organizationId, ctx.orgId), sql`${followUpStages.milestone} is not null`));
      const milestones = Object.fromEntries(marked.map((m) => [m.milestone, m])) as Partial<Record<"returned" | "connected", { name: string; position: number }>>;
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
        // By milestone, not position: churches rename and reorder their stages.
        returnRate: milestones.returned ? pct(await reached(milestones.returned.position)) : null,
        returnStage: milestones.returned?.name ?? null,
        connectionRate: milestones.connected ? pct(await reached(milestones.connected.position)) : null,
        connectionStage: milestones.connected?.name ?? null,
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
      const [added] = await tx.select({ n: count() }).from(people).where(and(base, gte(people.createdAt, start)));
      const [addedPrev] = await tx.select({ n: count() }).from(people).where(and(base, gte(people.createdAt, prevStart), lt(people.createdAt, start)));
      const [everyone] = await tx.select({ n: count() }).from(people).where(base);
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
        total: everyone?.n ?? 0,
        added: added?.n ?? 0,
        addedChange: change(added?.n ?? 0, addedPrev?.n ?? 0),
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

/* ─────────────────────────── Workspace home KPIs ─────────────────────────── */

export type DashboardKpis = {
  today: string;
  monthStart: string;
  attendance?: { weeks: WeekPoint[]; lastWeek: number; average: number };
  firstTimers?: { thisMonth: number; returnRate: number | null; cohort: number };
  newPeople?: number;
  groupConnection?: { connected: number; active: number; percent: number | null };
  funnel?: { name: string; position: number; reached: number }[];
  care?: { open: number; urgent: number };
  prayer?: { newThisMonth: number; answeredThisMonth: number };
  giving?: { currency: string; total: number }[];
};

/**
 * Numbers for the workspace home. Every section is computed only when the
 * viewer can open that module, using the module's own visibility rules.
 */
export async function dashboardKpis(ctx: Ctx): Promise<DashboardKpis> {
  return ctx.run(async (tx) => {
    const cal = await churchCalendar(tx, ctx.orgId);
    const month = monthStart(cal.today);
    const out: DashboardKpis = { today: cal.today, monthStart: month };

    if (ctx.can("attendance.view") || ctx.can("attendance.record")) {
      const { weeks } = await attendanceTrend(ctx, 13, tx);
      const held = weeks.filter((w) => w.total > 0);
      out.attendance = {
        weeks,
        lastWeek: held.at(-1)?.total ?? 0,
        average: held.length ? Math.round(held.reduce((s, w) => s + w.total, 0) / held.length) : 0,
      };
    }

    if (ctx.can("people.view")) {
      const base = and(eq(people.organizationId, ctx.orgId), isNull(people.deletedAt));
      const [ft] = await tx
        .select({ n: count() })
        .from(people)
        .where(and(base, gte(people.firstVisitAt, month), sql`${people.firstVisitAt} <= ${cal.today}::date`));
      // Return rate: first-timers from 4–13 weeks ago who were back within four weeks of their first visit.
      const [ret] = await tx
        .select({
          cohort: count(),
          returned: sql<number>`count(*) filter (where exists (select 1 from ${attendance} a where a.person_id = ${q(people.id)} and a.date > ${q(people.firstVisitAt)} and a.date <= ${q(people.firstVisitAt)} + 28))::int`,
        })
        .from(people)
        .where(and(base, sql`${people.firstVisitAt} > ${cal.today}::date - 91`, sql`${people.firstVisitAt} <= ${cal.today}::date - 28`));
      out.firstTimers = {
        thisMonth: ft?.n ?? 0,
        cohort: ret?.cohort ?? 0,
        returnRate: ret?.cohort ? Math.round(((ret.returned ?? 0) / ret.cohort) * 100) : null,
      };
      const [np] = await tx
        .select({ n: count() })
        .from(people)
        .where(and(base, sql`(${people.createdAt} at time zone ${cal.timezone})::date >= ${month}::date`));
      out.newPeople = np?.n ?? 0;
      const activeWhere = and(base, sql`${people.status} in ('member','regular')`);
      const [active] = await tx.select({ n: count() }).from(people).where(activeWhere);
      const [connected] = await tx
        .select({ n: countDistinct(groupMembers.personId) })
        .from(groupMembers)
        .innerJoin(people, eq(people.id, groupMembers.personId))
        .innerJoin(groups, and(eq(groups.id, groupMembers.groupId), isNull(groups.deletedAt)))
        .where(activeWhere);
      out.groupConnection = {
        active: active?.n ?? 0,
        connected: connected?.n ?? 0,
        percent: active?.n ? Math.round(((connected?.n ?? 0) / active.n) * 100) : null,
      };
    }

    if (ctx.can("followup.view")) {
      // Everyone whose journey started in the last year, by the furthest stage reached.
      const rows = await tx.execute<{ name: string; position: number; reached: number }>(sql`
        select s.name, s.position,
          (select count(*)::int from follow_ups f join follow_up_stages s2 on s2.id = f.stage_id
           where f.organization_id = ${ctx.orgId} and f.created_at > now() - interval '365 days' and s2.position >= s.position) as reached
        from follow_up_stages s where s.organization_id = ${ctx.orgId} order by s.position`);
      out.funnel = rows.map((r) => ({ name: r.name, position: Number(r.position), reached: Number(r.reached) }));
    }

    const careV = careVisibility(ctx);
    if (careV) {
      const [c] = await tx
        .select({ open: count(), urgent: sql<number>`count(*) filter (where ${careCases.priority} = 'urgent')::int` })
        .from(careCases)
        .where(and(careV, isNull(careCases.deletedAt), sql`${careCases.status} <> 'resolved'`));
      out.care = { open: c?.open ?? 0, urgent: c?.urgent ?? 0 };
    }

    {
      const v = prayerVisibility(ctx);
      const since = sql`(${month}::date)::timestamp at time zone ${cal.timezone}`;
      const [n] = await tx.select({ n: count() }).from(prayerRequests).where(and(v, gte(prayerRequests.createdAt, since)));
      const [a] = await tx.select({ n: count() }).from(prayerRequests).where(and(v, gte(prayerRequests.answeredAt, since)));
      out.prayer = { newThisMonth: n?.n ?? 0, answeredThisMonth: a?.n ?? 0 };
    }

    if (ctx.can("giving.view")) {
      out.giving = await tx
        .select({ currency: donations.currency, total: sql<number>`sum(${donations.amountMinor})::bigint`.mapWith(Number) })
        .from(donations)
        .where(and(eq(donations.organizationId, ctx.orgId), gte(donations.receivedAt, month), sql`${donations.receivedAt} <= ${cal.today}::date`))
        .groupBy(donations.currency)
        .orderBy(desc(sql`sum(${donations.amountMinor})`));
    }
    return out;
  });
}
