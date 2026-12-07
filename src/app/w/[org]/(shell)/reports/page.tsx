import { ArrowDownRight, ArrowUpRight, ChartNoAxesColumn, Minus } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { FilterTabs } from "@/components/app/filters";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { reportsOverview, type Trend } from "@/server/services/reports";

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

type FU = { visitors: number; visitorsChange: number | null; completed: number; responseRate: number | null; returnRate: number | null; returnStage: string | null; connectionRate: number | null; connectionStage: string | null; weekly: Trend };
type DI = { active: number; completedInPeriod: number; startedInPeriod: number };
type CA = { openedInPeriod: number; resolvedInPeriod: number };
type PR = { newInPeriod: number; change: number | null; answeredInPeriod: number; active: number };
type PE = { total: number; added: number; addedChange: number | null; newMembers: number; groupParticipation: number | null; engaged: Trend; engagementChange: number | null };

export default async function ReportsPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ days?: string }> }) {
  const { org } = await params;
  const { days: d } = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("reports.view")) return <AccessDenied what="reports" />;
  const days = [7, 30, 90].includes(Number(d)) ? Number(d) : 30;
  const { sections, care } = await reportsOverview(ctx, days);
  const fu = sections.followup as FU | undefined;
  const di = sections.discipleship as DI | undefined;
  const ca = sections.care as CA | undefined;
  const pr = sections.prayer as PR | undefined;
  const pe = sections.people as PE | undefined;
  const base = `/w/${org}/reports`;

  const observations: string[] = [];
  if (fu?.visitorsChange) observations.push(`Visitors ${fu.visitorsChange > 0 ? "increased" : "decreased"} ${Math.abs(fu.visitorsChange)}% compared with the previous ${days} days.`);
  if (pr?.change) observations.push(`${pr.change > 0 ? "More" : "Fewer"} prayer requests this period (${pr.change > 0 ? "+" : ""}${pr.change}%).`);
  if (pe?.engagementChange) observations.push(`Weekly engagement ${pe.engagementChange > 0 ? "rose" : "dipped"} ${Math.abs(pe.engagementChange)}% against the recent average.`);
  if (fu?.responseRate !== null && fu?.responseRate !== undefined && fu.responseRate < 60) observations.push(`Only ${fu.responseRate}% of recent visitors have been contacted. Consider adding follow-up capacity.`);

  return (
    <div className="animate-rise">
      <PageHeader
        title="Reports"
        description="Observable changes that help your leaders ask better questions. Never a score."
        actions={
          <FilterTabs
            label="Period"
            active={String(days)}
            items={[7, 30, 90].map((n) => ({ key: String(n), label: `${n} days`, href: `${base}?days=${n}` }))}
          />
        }
      />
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
      {!fu && !di && !ca && !pr && !pe && (
        <Card>
          <EmptyState
            icon={<ChartNoAxesColumn />}
            title="No report sections for your role"
            description="Reports show the areas you work in: follow-up, discipleship, care, prayer or people. Ask your church administrator if you need access to one of them."
          />
        </Card>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        {fu && (
          <Card>
            <CardHeader title="Follow-Up" action={<Link href={`/w/${org}/follow-up`} className="text-[13px] text-emerald-700 hover:underline">Open</Link>} />
            <div className="grid grid-cols-2 gap-6 px-5 pb-5 sm:grid-cols-3">
              <Metric label={`Visitors (${days}d)`} value={fu.visitors} change={fu.visitorsChange} />
              <Metric label="Follow-ups completed" value={fu.completed} />
              <Metric label="Response rate" value={fu.responseRate} suffix="%" />
              <Metric label={fu.returnStage ? `Reached “${fu.returnStage}”` : "Came back (no stage marked)"} value={fu.returnRate} suffix="%" />
              <Metric label={fu.connectionStage ? `Reached “${fu.connectionStage}”` : "Connected (no stage marked)"} value={fu.connectionRate} suffix="%" />
            </div>
            <div className="border-t border-sand-100 px-5 py-4">
              <p className="mb-3 text-xs text-sand-500">New visitors per week</p>
              <Bars data={fu.weekly} label="New visitors per week" />
            </div>
          </Card>
        )}
        {pe && (
          <Card>
            <CardHeader title="People" action={<Link href={`/w/${org}/people`} className="text-[13px] text-emerald-700 hover:underline">Open</Link>} />
            <div className="grid grid-cols-2 gap-6 px-5 pb-5 sm:grid-cols-3">
              <Metric label="In the directory" value={pe.total} />
              <Metric label={`People added (${days}d)`} value={pe.added} change={pe.addedChange} />
              <Metric label={`New members (${days}d)`} value={pe.newMembers} />
              <Metric label="In a group" value={pe.groupParticipation} suffix="%" />
              <Metric label="Engagement this week" value={pe.engaged.at(-1)?.value ?? 0} change={pe.engagementChange} />
            </div>
            <div className="border-t border-sand-100 px-5 py-4">
              <p className="mb-3 text-xs text-sand-500">People attending each week (services and groups)</p>
              <Bars data={pe.engaged} label="People attending each week" />
            </div>
          </Card>
        )}
        {di && (
          <Card>
            <CardHeader title="Discipleship" />
            <div className="grid grid-cols-3 gap-6 px-5 pb-5">
              <Metric label="Active participants" value={di.active} />
              <Metric label={`Started (${days}d)`} value={di.startedInPeriod} />
              <Metric label={`Completed (${days}d)`} value={di.completedInPeriod} />
            </div>
          </Card>
        )}
        {ca && care && (
          <Card>
            <CardHeader title="Care" />
            <div className="grid grid-cols-2 gap-6 px-5 pb-5 sm:grid-cols-4">
              <Metric label="Open cases" value={care.open} />
              <Metric label="Urgent" value={care.urgent} />
              <Metric label={`Resolved (${days}d)`} value={ca.resolvedInPeriod} />
              <Metric label="Avg. days to resolve" value={care.avgResolutionDays ? Math.round(care.avgResolutionDays * 10) / 10 : null} />
            </div>
          </Card>
        )}
        {pr && (
          <Card>
            <CardHeader title="Prayer" />
            <div className="grid grid-cols-3 gap-6 px-5 pb-5">
              <Metric label={`New requests (${days}d)`} value={pr.newInPeriod} change={pr.change} />
              <Metric label="Active requests" value={pr.active} />
              <Metric label={`Answered (${days}d)`} value={pr.answeredInPeriod} />
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
