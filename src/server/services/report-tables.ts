import "server-only";
import { and, asc, eq, gte, lt, sql } from "drizzle-orm";
import { ABSENCE_REVIEW_STATUS_LABELS, outcomeOf, TASK_OUTCOMES, WEEKDAYS } from "@/lib/constants";
import { formatDate } from "@/lib/utils";
import { countWeekdays, csvCell, RETURN_RATE_DEFINITION, type ReportPeriod } from "@/lib/report-period";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { absenceReviews, attendance, followUpTasks, groupReports, groups, users } from "@/server/db/schema";
import { audit } from "./audit";
import { groupVisibility } from "./groups";
import type { ReportsOverview } from "./reports";

export type Cell = string | number | null;
export type Column = { key: string; label: string; kind?: "number" | "percent" | "money" };
export type ReportTable = {
  key: string;
  title: string;
  description: string;
  columns: Column[];
  rows: Record<string, Cell>[];
  totals?: Record<string, Cell>;
  empty: string;
};

export const REPORT_TABLE_KEYS = ["summary", "services", "groups", "group_reports", "outcomes", "workers", "absence"] as const;
export type ReportTableKey = (typeof REPORT_TABLE_KEYS)[number];

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null);
const avg = (n: number, d: number) => (d ? Math.round((n / d) * 10) / 10 : null);
const sum = (rows: Record<string, Cell>[], key: string) => rows.reduce((a, r) => a + (Number(r[key]) || 0), 0);
const kindLabel: Record<string, string> = { house_fellowship: "House fellowship", sunday_school: "Sunday school", small_group: "Group" };

/** Attendance at each service: how often it was held and how many came. */
async function servicesTable(tx: Tx, ctx: Ctx, p: ReportPeriod): Promise<ReportTable> {
  const rows = await tx.execute<{ name: string; held: number; total: number; first_timers: number; marked: number }>(sql`
    select s.name,
      count(*) filter (where greatest(o.men + o.women + o.children, m.n) > 0)::int as held,
      coalesce(sum(greatest(o.men + o.women + o.children, m.n)), 0)::int as total,
      coalesce(sum(o.first_timers), 0)::int as first_timers,
      coalesce(sum(m.n), 0)::int as marked
    from service_occurrences o
    join services s on s.id = o.service_id
    cross join lateral (select count(*)::int as n from attendance a where a.occurrence_id = o.id) m
    where o.organization_id = ${ctx.orgId} and o.date between ${p.from}::date and ${p.to}::date
    group by s.id, s.name
    order by s.name`);
  const out = rows.map((r) => ({
    service: r.name,
    held: Number(r.held),
    total: Number(r.total),
    average: avg(Number(r.total), Number(r.held)),
    firstTimers: Number(r.first_timers),
    marked: Number(r.marked),
  }));
  const held = sum(out, "held");
  const total = sum(out, "total");
  return {
    key: "services",
    title: "Attendance by service",
    description: "The headcount, or the names marked if that's higher. First-timers come from the ushers' count.",
    columns: [
      { key: "service", label: "Service" },
      { key: "held", label: "Times held", kind: "number" },
      { key: "total", label: "Total attendance", kind: "number" },
      { key: "average", label: "Average", kind: "number" },
      { key: "firstTimers", label: "First-timers", kind: "number" },
      { key: "marked", label: "Names marked", kind: "number" },
    ],
    rows: out,
    totals: out.length > 1 ? { service: "All services", held, total, average: avg(total, held), firstTimers: sum(out, "firstTimers"), marked: sum(out, "marked") } : undefined,
    empty: "No service attendance was recorded in this period.",
  };
}

/** Attendance at each group the viewer can see. */
async function groupsTable(tx: Tx, ctx: Ctx, p: ReportPeriod, v: ReturnType<typeof groupVisibility>): Promise<ReportTable> {
  const rows = await tx
    .select({
      name: groups.name,
      kind: groups.kind,
      members: sql<number>`(select count(*)::int from group_members gm where gm.group_id = ${groups.id})`,
      meetings: sql<number>`count(distinct ${attendance.date})::int`,
      total: sql<number>`count(${attendance.id})::int`,
      people: sql<number>`count(distinct ${attendance.personId})::int`,
    })
    .from(groups)
    .leftJoin(attendance, and(eq(attendance.groupId, groups.id), sql`${attendance.date} between ${p.from}::date and ${p.to}::date`))
    .where(v)
    .groupBy(groups.id)
    .orderBy(asc(groups.name));
  const out = rows.map((r) => ({
    group: r.name,
    kind: kindLabel[r.kind] ?? r.kind,
    members: r.members,
    meetings: r.meetings,
    total: r.total,
    average: avg(r.total, r.meetings),
    people: r.people,
    reach: pct(r.people, r.members),
  }));
  return {
    key: "groups",
    title: "Attendance by group",
    description: "From the names marked at each meeting. “Members who came” counts each person once.",
    columns: [
      { key: "group", label: "Group" },
      { key: "kind", label: "Type" },
      { key: "members", label: "Members", kind: "number" },
      { key: "meetings", label: "Meetings", kind: "number" },
      { key: "total", label: "Total attendance", kind: "number" },
      { key: "average", label: "Average", kind: "number" },
      { key: "people", label: "Different people", kind: "number" },
      { key: "reach", label: "Members who came", kind: "percent" },
    ],
    rows: out,
    empty: "No groups yet.",
  };
}

/** Weekly reports per group: sent, missing, attendance, visitors and offering. */
async function groupReportsTable(tx: Tx, ctx: Ctx, p: ReportPeriod, v: ReturnType<typeof groupVisibility>): Promise<ReportTable> {
  const rows = await tx
    .select({
      name: groups.name,
      meetingDay: groups.meetingDay,
      createdAt: groups.createdAt,
      leader: users.name,
      reports: sql<number>`count(${groupReports.id})::int`,
      met: sql<number>`count(${groupReports.id}) filter (where ${groupReports.met})::int`,
      present: sql<number>`coalesce(sum(${groupReports.present}) filter (where ${groupReports.met}), 0)::int`,
      visitors: sql<number>`coalesce(sum(jsonb_array_length(${groupReports.visitors})), 0)::int`,
      offering: sql<number>`coalesce(sum(${groupReports.offeringMinor}), 0)::bigint`.mapWith(Number),
      attention: sql<number>`count(${groupReports.id}) filter (where ${groupReports.needsAttention} is not null and ${groupReports.needsAttention} <> '')::int`,
    })
    .from(groups)
    .leftJoin(users, eq(users.id, groups.leaderId))
    .leftJoin(groupReports, and(eq(groupReports.groupId, groups.id), sql`${groupReports.meetingDate} between ${p.from}::date and ${p.to}::date`))
    .where(v)
    .groupBy(groups.id, users.name)
    .orderBy(asc(groups.name));
  const out = rows.map((r) => {
    const day = WEEKDAYS.findIndex((d) => d.toLowerCase() === (r.meetingDay ?? "").toLowerCase());
    // Only meetings since the group was created count as expected.
    const created = r.createdAt.toISOString().slice(0, 10);
    const expected = day >= 0 ? countWeekdays(day, created > p.from ? created : p.from, p.to) : null;
    return {
      group: r.name,
      leader: r.leader ?? "",
      expected,
      reports: r.reports,
      missing: expected === null ? null : Math.max(0, expected - r.reports),
      notMet: r.reports - r.met,
      average: avg(r.present, r.met),
      visitors: r.visitors,
      offering: r.offering / 100,
      attention: r.attention,
    };
  });
  return {
    key: "group_reports",
    title: "Weekly group reports",
    description: "Expected reports come from each group's meeting day. Offering is as reported by leaders, before confirmation.",
    columns: [
      { key: "group", label: "Group" },
      { key: "leader", label: "Leader" },
      { key: "expected", label: "Expected", kind: "number" },
      { key: "reports", label: "Sent", kind: "number" },
      { key: "missing", label: "Missing", kind: "number" },
      { key: "notMet", label: "Didn't meet", kind: "number" },
      { key: "average", label: "Average present", kind: "number" },
      { key: "visitors", label: "Visitors", kind: "number" },
      { key: "offering", label: "Offering (NGN)", kind: "money" },
      { key: "attention", label: "Needs attention", kind: "number" },
    ],
    rows: out,
    totals:
      out.length > 1
        ? {
            group: "All groups",
            leader: "",
            expected: sum(out, "expected"),
            reports: sum(out, "reports"),
            missing: sum(out, "missing"),
            notMet: sum(out, "notMet"),
            average: null,
            visitors: sum(out, "visitors"),
            offering: sum(out, "offering"),
            attention: sum(out, "attention"),
          }
        : undefined,
    empty: "No groups yet.",
  };
}

/** What happened when the team tried to reach people. */
async function outcomesTable(tx: Tx, ctx: Ctx, p: ReportPeriod): Promise<ReportTable> {
  const rows = await tx
    .select({ result: followUpTasks.result, n: sql<number>`count(*)::int` })
    .from(followUpTasks)
    .where(and(eq(followUpTasks.organizationId, ctx.orgId), eq(followUpTasks.status, "completed"), gte(followUpTasks.completedAt, p.start), lt(followUpTasks.completedAt, p.end)))
    .groupBy(followUpTasks.result);
  const total = rows.reduce((a, r) => a + r.n, 0);
  const order = [...TASK_OUTCOMES.map((o) => o.key as string), "unrecorded"];
  const out = rows
    .map((r) => {
      const o = outcomeOf(r.result);
      return { key: r.result ?? "unrecorded", outcome: o?.label ?? "Done (no result recorded)", contact: o ? (o.contact ? "Yes" : "No") : "", count: r.n, share: pct(r.n, total) };
    })
    .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  return {
    key: "outcomes",
    title: "Follow-up outcomes",
    description: "Every follow-up task completed in this period, by what happened.",
    columns: [
      { key: "outcome", label: "Outcome" },
      { key: "contact", label: "Reached them" },
      { key: "count", label: "Tasks", kind: "number" },
      { key: "share", label: "Share", kind: "percent" },
    ],
    rows: out,
    totals: out.length > 1 ? { outcome: "All outcomes", contact: "", count: total, share: total ? 100 : null } : undefined,
    empty: "No follow-up tasks were completed in this period.",
  };
}

/** Each follow-up worker's results in the period, and what they have open now. */
async function workersTable(tx: Tx, ctx: Ctx, p: ReportPeriod): Promise<ReportTable> {
  const contact = TASK_OUTCOMES.filter((o) => o.contact).map((o) => o.key);
  const rows = await tx.execute<{ name: string | null; completed: number; reached: number; wrong: number; open: number; overdue: number }>(sql`
    with done as (
      select completed_by_id as user_id, count(*)::int as completed,
        count(*) filter (where result is null or result in (${sql.join(contact.map((c) => sql`${c}`), sql`, `)}))::int as reached,
        count(*) filter (where result = 'wrong_number')::int as wrong
      from follow_up_tasks
      where organization_id = ${ctx.orgId} and status = 'completed' and completed_at >= ${p.start.toISOString()}::timestamptz and completed_at < ${p.end.toISOString()}::timestamptz and completed_by_id is not null
      group by 1
    ), pending as (
      select assigned_to_id as user_id, count(*)::int as open, count(*) filter (where due_at < now())::int as overdue
      from follow_up_tasks
      where organization_id = ${ctx.orgId} and status = 'pending' and assigned_to_id is not null
      group by 1
    )
    select u.name, coalesce(d.completed, 0) as completed, coalesce(d.reached, 0) as reached, coalesce(d.wrong, 0) as wrong,
      coalesce(pe.open, 0) as open, coalesce(pe.overdue, 0) as overdue
    from (select user_id from done union select user_id from pending) ids
    left join users u on u.id = ids.user_id
    left join done d on d.user_id = ids.user_id
    left join pending pe on pe.user_id = ids.user_id
    order by coalesce(d.completed, 0) desc, u.name`);
  const out = rows.map((r) => ({
    worker: r.name ?? "Former team member",
    completed: Number(r.completed),
    reached: Number(r.reached),
    reachRate: pct(Number(r.reached), Number(r.completed)),
    wrong: Number(r.wrong),
    open: Number(r.open),
    overdue: Number(r.overdue),
  }));
  return {
    key: "workers",
    title: "Follow-up by worker",
    description: "Tasks completed in this period and how many reached the person. Open and overdue are as of today.",
    columns: [
      { key: "worker", label: "Team member" },
      { key: "completed", label: "Completed", kind: "number" },
      { key: "reached", label: "Reached", kind: "number" },
      { key: "reachRate", label: "Reach rate", kind: "percent" },
      { key: "wrong", label: "Wrong numbers", kind: "number" },
      { key: "open", label: "Open now", kind: "number" },
      { key: "overdue", label: "Overdue now", kind: "number" },
    ],
    rows: out,
    empty: "No follow-up tasks in this period.",
  };
}

/** Absence reviews opened in the period, by who they were given to. */
async function absenceTable(tx: Tx, ctx: Ctx, p: ReportPeriod): Promise<ReportTable> {
  const rows = await tx
    .select({
      reviewer: users.name,
      opened: sql<number>`count(*)::int`,
      open: sql<number>`count(*) filter (where ${absenceReviews.status} = 'open')::int`,
      reachedOut: sql<number>`count(*) filter (where ${absenceReviews.status} = 'reached_out')::int`,
      resolved: sql<number>`count(*) filter (where ${absenceReviews.status} = 'resolved')::int`,
      dismissed: sql<number>`count(*) filter (where ${absenceReviews.status} = 'dismissed')::int`,
      days: sql<number | null>`avg(extract(epoch from (${absenceReviews.resolvedAt} - ${absenceReviews.createdAt})) / 86400) filter (where ${absenceReviews.resolvedAt} is not null)`,
    })
    .from(absenceReviews)
    .leftJoin(users, eq(users.id, absenceReviews.assignedToId))
    .where(and(eq(absenceReviews.organizationId, ctx.orgId), gte(absenceReviews.createdAt, p.start), lt(absenceReviews.createdAt, p.end)))
    .groupBy(users.id, users.name)
    .orderBy(sql`count(*) desc`, asc(users.name));
  const out = rows.map((r) => ({
    reviewer: r.reviewer ?? "Not given to anyone",
    opened: r.opened,
    open: r.open,
    reachedOut: r.reachedOut,
    resolved: r.resolved,
    dismissed: r.dismissed,
    handled: pct(r.opened - r.open, r.opened),
    days: r.days === null ? null : Math.round(Number(r.days) * 10) / 10,
  }));
  const opened = sum(out, "opened");
  const open = sum(out, "open");
  const L = ABSENCE_REVIEW_STATUS_LABELS;
  return {
    key: "absence",
    title: "Absence reviews",
    description: "Reviews opened in this period for people who stopped coming, by who they were given to. Status is as of today.",
    columns: [
      { key: "reviewer", label: "Given to" },
      { key: "opened", label: "Opened", kind: "number" },
      { key: "open", label: `Still ${L.open.toLowerCase()}`, kind: "number" },
      { key: "reachedOut", label: L.reached_out, kind: "number" },
      { key: "resolved", label: L.resolved, kind: "number" },
      { key: "dismissed", label: L.dismissed, kind: "number" },
      { key: "handled", label: "Handled", kind: "percent" },
      { key: "days", label: "Days to close", kind: "number" },
    ],
    rows: out,
    totals:
      out.length > 1
        ? { reviewer: "Everyone", opened, open, reachedOut: sum(out, "reachedOut"), resolved: sum(out, "resolved"), dismissed: sum(out, "dismissed"), handled: pct(opened - open, opened), days: null }
        : undefined,
    empty: "No absence reviews were opened in this period.",
  };
}

/** The headline numbers as one table, for export. */
export function summaryTable(o: ReportsOverview): ReportTable {
  const rows: Record<string, Cell>[] = [];
  const add = (section: string, measure: string, value: Cell, note = "") => rows.push({ section, measure, value, note });
  if (o.people) {
    add("People", "In the directory", o.people.total);
    add("People", "People added", o.people.added);
    add("People", "New members", o.people.newMembers);
    add("People", "Members and regulars in a group (%)", o.people.groupParticipation);
    add("People", "Return rate (%)", o.people.returning.rate, `${RETURN_RATE_DEFINITION} ${o.people.returning.returned} of ${o.people.returning.cohort}.`);
  }
  if (o.followup) {
    add("Follow-up", "New visitors", o.followup.visitors);
    add("Follow-up", "Follow-up tasks completed", o.followup.completed);
    add("Follow-up", "Visitors contacted (%)", o.followup.responseRate);
    if (o.followup.returnStage) add("Follow-up", `Visitors who reached “${o.followup.returnStage}” (%)`, o.followup.returnedStageRate);
    if (o.followup.connectionStage) add("Follow-up", `Visitors who reached “${o.followup.connectionStage}” (%)`, o.followup.connectionRate);
  }
  if (o.discipleship) {
    add("Discipleship", "Active participants", o.discipleship.active, "As of today");
    add("Discipleship", "Started", o.discipleship.startedInPeriod);
    add("Discipleship", "Completed", o.discipleship.completedInPeriod);
  }
  if (o.care) {
    add("Care", "Cases opened", o.care.openedInPeriod);
    add("Care", "Cases resolved", o.care.resolvedInPeriod);
    add("Care", "Open cases", o.care.open, "As of today");
  }
  if (o.prayer) {
    add("Prayer", "New requests", o.prayer.newInPeriod);
    add("Prayer", "Answered", o.prayer.answeredInPeriod);
    add("Prayer", "Active requests", o.prayer.active, "As of today");
  }
  return {
    key: "summary",
    title: "Summary",
    description: `${formatDate(o.period.from)} to ${formatDate(o.period.to)}.`,
    columns: [
      { key: "section", label: "Area" },
      { key: "measure", label: "Measure" },
      { key: "value", label: "Value", kind: "number" },
      { key: "note", label: "Note" },
    ],
    rows,
    empty: "Nothing to show for your role.",
  };
}

/**
 * The breakdown tables the viewer may see. Each section follows its module's
 * permission: attendance, groups (only groups they can see), follow-up, people.
 */
export async function reportTables(ctx: Ctx, p: ReportPeriod, only?: ReportTableKey): Promise<ReportTable[]> {
  ctx.require("reports.view");
  const want = (k: ReportTableKey) => !only || only === k;
  const v = groupVisibility(ctx);
  return ctx.run(async (tx) => {
    const out: ReportTable[] = [];
    if (want("services") && (ctx.can("attendance.view") || ctx.can("attendance.record"))) out.push(await servicesTable(tx, ctx, p));
    if (want("groups") && v) out.push(await groupsTable(tx, ctx, p, v));
    if (want("group_reports") && v) out.push(await groupReportsTable(tx, ctx, p, v));
    if (want("outcomes") && ctx.can("followup.view")) out.push(await outcomesTable(tx, ctx, p));
    if (want("workers") && ctx.can("followup.assign")) out.push(await workersTable(tx, ctx, p));
    if (want("absence") && ctx.can("people.view")) out.push(await absenceTable(tx, ctx, p));
    return out;
  });
}

export function tableCsv(t: ReportTable): string {
  const lines = [t.columns.map((c) => csvCell(c.label)).join(",")];
  for (const r of [...t.rows, ...(t.totals ? [t.totals] : [])]) lines.push(t.columns.map((c) => csvCell(r[c.key])).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}

/** Records the export in the audit log (names of team members and groups leave KOIN). */
export async function auditReportExport(ctx: Ctx, key: string, p: ReportPeriod, ip?: string) {
  await ctx.run((tx) =>
    audit(tx, ctx, { action: "report.exported", summary: `Exported the “${key}” report, ${p.from} to ${p.to}`, resourceType: "report", metadata: { section: key, from: p.from, to: p.to } }, ip),
  );
}

