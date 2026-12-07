import "server-only";
import { and, count, countDistinct, desc, eq, gte, isNull, lt, sql, type AnyColumn, type SQL } from "drizzle-orm";
import { addDays, monthStart } from "@/lib/dates";
import { parsePeriod, RETURN_WINDOW_DAYS, type ReportPeriod } from "@/lib/report-period";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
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

function change(current: number, previous: number) {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 100);
}

/**
 * The return rate, defined once (see RETURN_RATE_DEFINITION): of the people
 * whose first visit was between these dates, how many came back to a service
 * or group within four weeks. First visits from the last four weeks are left
 * out because they haven't had four weeks yet.
 */
export async function firstTimerReturn(tx: Tx, orgId: string, from: string, to: string, today: string) {
  const last = to < addDays(today, -RETURN_WINDOW_DAYS) ? to : addDays(today, -RETURN_WINDOW_DAYS);
  if (from > last) return { cohort: 0, returned: 0, rate: null as number | null, from, to: last };
  const [r] = await tx
    .select({
      cohort: count(),
      returned: sql<number>`count(*) filter (where exists (select 1 from ${attendance} a where a.person_id = ${q(people.id)} and a.date > ${q(people.firstVisitAt)} and a.date <= ${q(people.firstVisitAt)} + ${sql.raw(String(RETURN_WINDOW_DAYS))}))::int`,
    })
    .from(people)
    .where(and(eq(people.organizationId, orgId), isNull(people.deletedAt), sql`${people.firstVisitAt} >= ${from}::date`, sql`${people.firstVisitAt} <= ${last}::date`));
  const cohort = r?.cohort ?? 0;
  const returned = Number(r?.returned ?? 0);
  return { cohort, returned, rate: cohort ? Math.round((returned / cohort) * 100) : null, from, to: last };
}

/** Week buckets for short periods, month buckets for long ones. */
function bucket(period: ReportPeriod, column: SQL | AnyColumn) {
  const unit = period.days > 120 ? "month" : "week";
  const trunc = sql`date_trunc(${sql.raw(`'${unit}'`)}, ${column}::timestamp)`;
  return { trunc, label: sql<string>`to_char(${trunc}, ${unit === "month" ? "Mon YYYY" : "Mon DD"})` };
}

export type ReportsOverview = {
  period: ReportPeriod;
  followup?: {
    visitors: number;
    visitorsChange: number | null;
    completed: number;
    responseRate: number | null;
    returnedStageRate: number | null;
    returnStage: string | null;
    connectionRate: number | null;
    connectionStage: string | null;
    weekly: Trend;
  };
  discipleship?: { active: number; completedInPeriod: number; startedInPeriod: number };
  care?: { openedInPeriod: number; resolvedInPeriod: number; open: number; urgent: number; avgResolutionDays: number | null };
  prayer?: { newInPeriod: number; change: number | null; answeredInPeriod: number; active: number };
  people?: {
    total: number;
    added: number;
    addedChange: number | null;
    newMembers: number;
    groupParticipation: number | null;
    engaged: Trend;
    engagementChange: number | null;
    returning: Awaited<ReturnType<typeof firstTimerReturn>>;
  };
};

/** Reads ?days= or ?from=&to= in the church's time zone. */
export async function resolvePeriod(ctx: Ctx, input: { days?: string; from?: string; to?: string }) {
  const cal = await ctx.run((tx) => churchCalendar(tx, ctx.orgId));
  return parsePeriod(input, cal.today, cal.timezone);
}

/**
 * Church reports. Each section is included only if the viewer can access
 * that module, and is computed with the module's own visibility rules.
 * No composite "health score" — just observable changes that help leaders ask better questions.
 */
export async function reportsOverview(ctx: Ctx, period: ReportPeriod): Promise<ReportsOverview> {
  ctx.require("reports.view");
  const { start, end, prevStart, from, to } = period;

  const out: ReportsOverview = { period };
  await ctx.run(async (tx) => {
    if (ctx.can("followup.view")) {
      const inPeriod = (a: Date, b: Date) => and(eq(followUps.organizationId, ctx.orgId), gte(followUps.createdAt, a), lt(followUps.createdAt, b));
      const [cur] = await tx.select({ n: count() }).from(followUps).where(inPeriod(start, end));
      const [prev] = await tx.select({ n: count() }).from(followUps).where(inPeriod(prevStart, start));
      const [contacted] = await tx
        .select({ n: count() })
        .from(followUps)
        .where(and(inPeriod(start, end), sql`${followUps.lastContactAt} is not null`));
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
            .where(and(inPeriod(start, end), gte(followUpStages.position, minPos)))
        )[0]?.n ?? 0;
      const [tasksDone] = await tx
        .select({ n: count() })
        .from(followUpTasks)
        .where(and(eq(followUpTasks.organizationId, ctx.orgId), eq(followUpTasks.status, "completed"), gte(followUpTasks.completedAt, start), lt(followUpTasks.completedAt, end)));
      const b = bucket(period, followUps.visitDate);
      const weekly = await tx
        .select({ label: b.label, n: count() })
        .from(followUps)
        .where(and(eq(followUps.organizationId, ctx.orgId), sql`${followUps.visitDate} between ${from}::date and ${to}::date`))
        .groupBy(b.trunc)
        .orderBy(b.trunc);
      const total = cur?.n ?? 0;
      const pct = (n: number) => (total ? Math.round((n / total) * 100) : null);
      out.followup = {
        visitors: total,
        visitorsChange: change(total, prev?.n ?? 0),
        completed: tasksDone?.n ?? 0,
        responseRate: pct(contacted?.n ?? 0),
        // By milestone, not position: churches rename and reorder their stages.
        returnedStageRate: milestones.returned ? pct(await reached(milestones.returned.position)) : null,
        returnStage: milestones.returned?.name ?? null,
        connectionRate: milestones.connected ? pct(await reached(milestones.connected.position)) : null,
        connectionStage: milestones.connected?.name ?? null,
        weekly: weekly.map((w) => ({ label: w.label, value: w.n })),
      };
    }

    if (ctx.can("discipleship.view")) {
      const base = eq(discipleshipParticipants.organizationId, ctx.orgId);
      const [active] = await tx.select({ n: count() }).from(discipleshipParticipants).where(and(base, eq(discipleshipParticipants.status, "active")));
      const [completed] = await tx
        .select({ n: count() })
        .from(discipleshipParticipants)
        .where(and(base, eq(discipleshipParticipants.status, "completed"), gte(discipleshipParticipants.completedAt, start), lt(discipleshipParticipants.completedAt, end)));
      const [started] = await tx
        .select({ n: count() })
        .from(discipleshipParticipants)
        .where(and(base, gte(discipleshipParticipants.startedAt, start), lt(discipleshipParticipants.startedAt, end)));
      out.discipleship = { active: active?.n ?? 0, completedInPeriod: completed?.n ?? 0, startedInPeriod: started?.n ?? 0 };
    }

    const careV = careVisibility(ctx);
    if (careV) {
      const [opened] = await tx.select({ n: count() }).from(careCases).where(and(careV, isNull(careCases.deletedAt), gte(careCases.createdAt, start), lt(careCases.createdAt, end)));
      const [resolved] = await tx.select({ n: count() }).from(careCases).where(and(careV, gte(careCases.resolvedAt, start), lt(careCases.resolvedAt, end)));
      out.care = { openedInPeriod: opened?.n ?? 0, resolvedInPeriod: resolved?.n ?? 0, open: 0, urgent: 0, avgResolutionDays: null };
    }

    {
      const v = prayerVisibility(ctx);
      const [cur] = await tx.select({ n: count() }).from(prayerRequests).where(and(v, gte(prayerRequests.createdAt, start), lt(prayerRequests.createdAt, end)));
      const [prev] = await tx.select({ n: count() }).from(prayerRequests).where(and(v, gte(prayerRequests.createdAt, prevStart), lt(prayerRequests.createdAt, start)));
      const [answered] = await tx.select({ n: count() }).from(prayerRequests).where(and(v, gte(prayerRequests.answeredAt, start), lt(prayerRequests.answeredAt, end)));
      const [active] = await tx
        .select({ n: count() })
        .from(prayerRequests)
        .where(and(v, sql`${prayerRequests.status} in ('new','assigned','praying','follow_up')`));
      out.prayer = { newInPeriod: cur?.n ?? 0, change: change(cur?.n ?? 0, prev?.n ?? 0), answeredInPeriod: answered?.n ?? 0, active: active?.n ?? 0 };
    }

    if (ctx.can("people.view")) {
      const base = and(eq(people.organizationId, ctx.orgId), isNull(people.deletedAt));
      const [members] = await tx
        .select({ n: count() })
        .from(people)
        .where(and(base, sql`${people.joinedAt} between ${from}::date and ${to}::date`));
      const [added] = await tx.select({ n: count() }).from(people).where(and(base, gte(people.createdAt, start), lt(people.createdAt, end)));
      const [addedPrev] = await tx.select({ n: count() }).from(people).where(and(base, gte(people.createdAt, prevStart), lt(people.createdAt, start)));
      const [everyone] = await tx.select({ n: count() }).from(people).where(base);
      const [total] = await tx.select({ n: count() }).from(people).where(and(base, sql`${people.status} in ('member','regular')`));
      const [inGroups] = await tx
        .select({ n: countDistinct(groupMembers.personId) })
        .from(groupMembers)
        .innerJoin(people, eq(people.id, groupMembers.personId))
        .innerJoin(groups, and(eq(groups.id, groupMembers.groupId), isNull(groups.deletedAt)))
        .where(and(base, sql`${people.status} in ('member','regular')`));
      const b = bucket(period, attendance.date);
      const weekly = await tx
        .select({ label: b.label, n: countDistinct(attendance.personId) })
        .from(attendance)
        .where(and(eq(attendance.organizationId, ctx.orgId), sql`${attendance.date} between ${from}::date and ${to}::date`))
        .groupBy(b.trunc)
        .orderBy(b.trunc);
      const series = weekly.map((w) => ({ label: w.label, value: w.n }));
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
        returning: await firstTimerReturn(tx, ctx.orgId, from, to, period.today),
      };
    }
  });
  if (out.care) {
    const stats = await careStats(ctx);
    if (stats) Object.assign(out.care, { open: stats.open, urgent: stats.urgent, avgResolutionDays: stats.avgResolutionDays ?? null });
  }
  return out;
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
      // Return rate, one definition everywhere: first visits from the last 13 weeks that have had four weeks to come back.
      const ret = await firstTimerReturn(tx, ctx.orgId, addDays(cal.today, -91), cal.today, cal.today);
      out.firstTimers = {
        thisMonth: ft?.n ?? 0,
        cohort: ret.cohort,
        returnRate: ret.rate,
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
