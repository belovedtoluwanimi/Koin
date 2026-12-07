import { ArrowDownRight, ArrowUpRight, ChartNoAxesColumn, Download, Minus } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { FilterTabs } from "@/components/app/filters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/primitives";
import { formatMoney } from "@/lib/money";
import { REPORT_PRESETS, RETURN_RATE_DEFINITION } from "@/lib/report-period";
import { cn, formatDate } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { reportTables, type Cell, type Column, type ReportTable } from "@/server/services/report-tables";
import { reportsOverview, resolvePeriod, type Trend } from "@/server/services/reports";

export const metadata = { title: "Reports" };

function Change({ value, invert }: { value: number | null | undefined; invert?: boolean }) {
  if (value === null || value === undefined) return null;
  const up = value > 0;
  const Icon = value === 0 ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium", value === 0 ? "text-sand-500" : up !== !!invert ? "text-success" : "text-warning")}>
      <Icon className="size-3.5" />
      {Math.abs(value)}%
    </span>
  );
}

function Metric({ label, value, change, suffix }: { label: string; value: number | null | undefined; change?: number | null; suffix?: string }) {
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <span className="text-[26px] font-semibold leading-none tracking-tight tabular">{value === null || value === undefined ? "—" : `${value.toLocaleString()}${suffix ?? ""}`}</span>
        <Change value={change} />
      </div>
      <p className="mt-2 text-[13px] text-sand-600">{label}</p>
    </div>
  );
}

/** Minimal accessible bar trend (real data, no chart library). */
function Bars({ data, label }: { data: Trend; label: string }) {
  if (data.length === 0) return <p className="text-sm text-sand-500">Not enough data yet.</p>;
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <figure>
      <div className="flex h-28 items-end gap-1.5" role="img" aria-label={`${label}: ${data.map((d) => `${d.label} ${d.value}`).join(", ")}`}>
        {data.map((d) => (
          <div key={d.label} className="flex flex-1 flex-col items-center gap-1">
            <span className="text-[10px] text-sand-500 tabular">{d.value}</span>
            <div className="w-full rounded-t-sm bg-emerald-500/80" style={{ height: `${Math.max((d.value / max) * 88, 2)}px` }} />
          </div>
        ))}
      </div>
      <figcaption className="mt-1.5 flex gap-1.5">
        {data.map((d) => (
          <span key={d.label} className="flex-1 truncate text-center text-[10px] text-sand-400">
            {d.label}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

function cell(v: Cell, kind?: Column["kind"]) {
  if (v === null || v === undefined || v === "") return kind ? "—" : "";
  if (kind === "percent") return `${v}%`;
  if (kind === "money") return formatMoney(Math.round(Number(v) * 100), "NGN");
  return typeof v === "number" ? v.toLocaleString() : v;
}

/** A breakdown table with its own CSV download. */
function TableSection({ t, csv }: { t: ReportTable; csv: string }) {
  return (
    <Card className="overflow-hidden">
      <CardHeader
        title={t.title}
        description={t.description}
        action={
          <a href={csv} className="inline-flex items-center gap-1 text-[13px] text-emerald-700 hover:underline" download>
            <Download className="size-3.5" /> CSV
          </a>
        }
      />
      {t.rows.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-sand-500">{t.empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-sand-100 bg-sand-50 text-left text-[12px] text-sand-500">
                {t.columns.map((c) => (
                  <th key={c.key} scope="col" className={cn("px-4 py-2 font-medium whitespace-nowrap first:pl-5 last:pr-5", c.kind && "text-right")}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.rows.map((r, i) => (
                <tr key={i} className="border-b border-sand-100 last:border-0">
                  {t.columns.map((c, j) =>
                    j === 0 ? (
                      <th key={c.key} scope="row" className="px-4 py-2 pl-5 text-left font-medium">
                        {cell(r[c.key] ?? null)}
                      </th>
                    ) : (
                      <td key={c.key} className={cn("px-4 py-2 last:pr-5", c.kind && "text-right tabular")}>
                        {cell(r[c.key] ?? null, c.kind)}
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
            {t.totals && (
              <tfoot>
                <tr className="border-t border-sand-200 bg-sand-50 font-medium">
                  {t.columns.map((c, j) =>
                    j === 0 ? (
                      <th key={c.key} scope="row" className="px-4 py-2 pl-5 text-left">
                        {cell(t.totals![c.key] ?? null)}
                      </th>
                    ) : (
                      <td key={c.key} className={cn("px-4 py-2 last:pr-5", c.kind && "text-right tabular")}>
                        {cell(t.totals![c.key] ?? null, c.kind)}
                      </td>
                    ),
                  )}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </Card>
  );
}

export default async function ReportsPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ days?: string; from?: string; to?: string }> }) {
  const { org } = await params;
  const sp = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("reports.view")) return <AccessDenied what="reports" />;
  const period = await resolvePeriod(ctx, sp);
  const [overview, tables] = await Promise.all([reportsOverview(ctx, period), reportTables(ctx, period)]);
  const { followup: fu, discipleship: di, care: ca, prayer: pr, people: pe } = overview;
  const base = `/w/${org}/reports`;
  const range = period.preset ? `days=${period.preset}` : `from=${period.from}&to=${period.to}`;
  const csv = (key: string) => `/api/v1/orgs/${org}/reports/export?section=${key}&${range}`;
  const span = period.preset ? `the last ${period.preset} days` : "this period";
  const short = period.preset ? `${period.preset}d` : "period";

  const observations: string[] = [];
  if (fu?.visitorsChange) observations.push(`Visitors ${fu.visitorsChange > 0 ? "increased" : "decreased"} ${Math.abs(fu.visitorsChange)}% compared with the ${period.days} days before.`);
  if (pr?.change) observations.push(`${pr.change > 0 ? "More" : "Fewer"} prayer requests this period (${pr.change > 0 ? "+" : ""}${pr.change}%).`);
  if (pe?.engagementChange) observations.push(`Attendance in the latest ${period.days > 120 ? "month" : "week"} ${pe.engagementChange > 0 ? "rose" : "dipped"} ${Math.abs(pe.engagementChange)}% against the average before it.`);
  if (fu?.responseRate !== null && fu?.responseRate !== undefined && fu.responseRate < 60) observations.push(`Only ${fu.responseRate}% of visitors in ${span} have been contacted. Consider adding follow-up capacity.`);
  const missing = tables.find((t) => t.key === "group_reports")?.totals?.missing;
  if (typeof missing === "number" && missing > 0) observations.push(`${missing} weekly group report${missing === 1 ? " is" : "s are"} missing for ${span}.`);

  return (
    <div className="animate-rise">
      <PageHeader
        title="Reports"
        description={`${formatDate(period.from)} to ${formatDate(period.to)}. Observable changes that help your leaders ask better questions. Never a score.`}
        actions={
          <a href={csv("summary")} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-sand-200 bg-surface px-3 text-sm font-medium hover:bg-sand-50" download>
            <Download className="size-4" /> Summary CSV
          </a>
        }
      />
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <FilterTabs
          label="Period"
          active={period.preset ? String(period.preset) : "custom"}
          items={[
            ...REPORT_PRESETS.map((n) => ({ key: String(n), label: n === 365 ? "12 months" : `${n} days`, href: `${base}?days=${n}` })),
            ...(period.preset ? [] : [{ key: "custom", label: "Custom", href: `${base}?from=${period.from}&to=${period.to}` }]),
          ]}
        />
        <form method="get" action={base} className="flex flex-wrap items-end gap-2" aria-label="Choose dates">
          <label className="flex flex-col gap-1 text-[13px] font-medium text-sand-700">
            From
            <Input type="date" name="from" defaultValue={period.from} max={period.today} className="h-9 w-40" />
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium text-sand-700">
            To
            <Input type="date" name="to" defaultValue={period.to} max={period.today} className="h-9 w-40" />
          </label>
          <Button type="submit" variant="secondary" size="sm" className="h-9">
            Show
          </Button>
        </form>
      </div>
      {observations.length > 0 && (
        <Card className="mb-6 p-5">
          <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-[0.08em] text-sand-500">Worth noticing</h2>
          <ul className="flex flex-col gap-1.5 text-[15px] text-ink">
            {observations.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </Card>
      )}
      {!fu && !di && !ca && !pr && !pe && tables.length === 0 && (
        <Card>
          <EmptyState
            icon={<ChartNoAxesColumn />}
            title="No report sections for your role"
            description="Reports show the areas you work in: follow-up, discipleship, care, prayer, groups or people. Ask your church administrator if you need access to one of them."
          />
        </Card>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        {fu && (
          <Card>
            <CardHeader title="Follow-Up" action={<Link href={`/w/${org}/follow-up`} className="text-[13px] text-emerald-700 hover:underline">Open</Link>} />
            <div className="grid grid-cols-2 gap-6 px-5 pb-5 sm:grid-cols-3">
              <Metric label={`Visitors (${short})`} value={fu.visitors} change={fu.visitorsChange} />
              <Metric label="Follow-ups completed" value={fu.completed} />
              <Metric label="Visitors contacted" value={fu.responseRate} suffix="%" />
              <Metric label={fu.returnStage ? `Reached “${fu.returnStage}”` : "Came back (no stage marked)"} value={fu.returnedStageRate} suffix="%" />
              <Metric label={fu.connectionStage ? `Reached “${fu.connectionStage}”` : "Connected (no stage marked)"} value={fu.connectionRate} suffix="%" />
            </div>
            <div className="border-t border-sand-100 px-5 py-4">
              <p className="mb-3 text-xs text-sand-500">New visitors per {period.days > 120 ? "month" : "week"}</p>
              <Bars data={fu.weekly} label="New visitors" />
            </div>
          </Card>
        )}
        {pe && (
          <Card>
            <CardHeader title="People" action={<Link href={`/w/${org}/people`} className="text-[13px] text-emerald-700 hover:underline">Open</Link>} />
            <div className="grid grid-cols-2 gap-6 px-5 pb-5 sm:grid-cols-3">
              <Metric label="In the directory" value={pe.total} />
              <Metric label={`People added (${short})`} value={pe.added} change={pe.addedChange} />
              <Metric label={`New members (${short})`} value={pe.newMembers} />
              <Metric label="In a group" value={pe.groupParticipation} suffix="%" />
              <div>
                <Metric label="Return rate" value={pe.returning.rate} suffix="%" />
                <p className="mt-1 text-[12px] text-sand-500" data-testid="return-rate-definition">
                  {pe.returning.cohort ? `${pe.returning.returned} of ${pe.returning.cohort}. ` : "Shows once first-timers have had four weeks. "}
                  {RETURN_RATE_DEFINITION}
                </p>
              </div>
            </div>
            <div className="border-t border-sand-100 px-5 py-4">
              <p className="mb-3 text-xs text-sand-500">People attending each {period.days > 120 ? "month" : "week"} (services and groups)</p>
              <Bars data={pe.engaged} label="People attending" />
            </div>
          </Card>
        )}
        {di && (
          <Card>
            <CardHeader title="Discipleship" />
            <div className="grid grid-cols-3 gap-6 px-5 pb-5">
              <Metric label="Active participants" value={di.active} />
              <Metric label={`Started (${short})`} value={di.startedInPeriod} />
              <Metric label={`Completed (${short})`} value={di.completedInPeriod} />
            </div>
          </Card>
        )}
        {ca && (
          <Card>
            <CardHeader title="Care" />
            <div className="grid grid-cols-2 gap-6 px-5 pb-5 sm:grid-cols-4">
              <Metric label="Open cases" value={ca.open} />
              <Metric label="Urgent" value={ca.urgent} />
              <Metric label={`Resolved (${short})`} value={ca.resolvedInPeriod} />
              <Metric label="Avg. days to resolve" value={ca.avgResolutionDays ? Math.round(ca.avgResolutionDays * 10) / 10 : null} />
            </div>
          </Card>
        )}
        {pr && (
          <Card>
            <CardHeader title="Prayer" />
            <div className="grid grid-cols-3 gap-6 px-5 pb-5">
              <Metric label={`New requests (${short})`} value={pr.newInPeriod} change={pr.change} />
              <Metric label="Active requests" value={pr.active} />
              <Metric label={`Answered (${short})`} value={pr.answeredInPeriod} />
            </div>
          </Card>
        )}
      </div>
      {tables.length > 0 && (
        <section aria-labelledby="breakdowns" className="mt-10">
          <h2 id="breakdowns" className="mb-4 text-lg font-semibold">
            Breakdowns
          </h2>
          <div className="flex flex-col gap-6">
            {tables.map((t) => (
              <TableSection key={t.key} t={t} csv={csv(t.key)} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
