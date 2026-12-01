import { HeartHandshake, Plus } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { FilterTabs } from "@/components/app/filters";
import { StatusBadge } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { Avatar, Card, EmptyState, PageHeader, Stat } from "@/components/ui/primitives";
import { label } from "@/lib/constants";
import { cn, relative } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { careStats, listCases } from "@/server/services/care";

export const metadata = { title: "Care" };

export default async function CarePage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ filter?: string }> }) {
  const { org } = await params;
  const { filter = "active" } = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.canAny("care.view", "care.view_all")) return <AccessDenied what="care" />;
  const base = `/w/${org}/care`;
  const [cases, stats] = await Promise.all([
    listCases(ctx, { status: filter === "resolved" ? "resolved" : filter === "all" ? "all" : "active", mine: filter === "mine" }),
    careStats(ctx),
  ]);

  return (
    <div className="animate-rise">
      <PageHeader
        title="Care"
        description={ctx.can("care.view_all") ? "Never lose track of someone who needs care." : "The people you're walking alongside."}
        actions={
          ctx.can("care.create") ? (
            <Button asChild>
              <Link href={`${base}/new`}>
                <Plus /> Open care case
              </Link>
            </Button>
          ) : null
        }
      />
      {stats && (
        <Card className="mb-6 grid grid-cols-2 gap-6 p-5 sm:grid-cols-4">
          <Stat label="Open cases" value={stats.open} />
          <Stat label="Urgent" value={stats.urgent} />
          <Stat label="Need action" value={stats.needsAction} />
          <Stat label="Avg. days to resolve" value={stats.avgResolutionDays ? stats.avgResolutionDays.toFixed(1) : "—"} />
        </Card>
      )}
      <div className="mb-4">
        <FilterTabs
          label="Filter cases"
          active={filter}
          items={[
            { key: "active", label: "Active", href: base },
            { key: "mine", label: "Assigned to me", href: `${base}?filter=mine` },
            { key: "resolved", label: "Resolved", href: `${base}?filter=resolved` },
            { key: "all", label: "All", href: `${base}?filter=all` },
          ]}
        />
      </div>
      {cases.length === 0 ? (
        <Card>
          <EmptyState
            icon={<HeartHandshake />}
            title={filter === "resolved" ? "No resolved cases yet" : "No one is waiting on care right now"}
            description="When someone in your church is going through a difficult season, open a care case so the right people can walk with them."
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-2">
          {cases.map((c) => {
            const late = c.nextActionAt && new Date(c.nextActionAt) < new Date() && c.status !== "resolved";
            return (
              <li key={c.id}>
                <Link href={`${base}/${c.id}`} className="flex flex-col gap-3 rounded-lg border border-sand-200 bg-surface p-4 shadow-card transition-shadow hover:shadow-pop sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar name={`${c.firstName} ${c.lastName}`} />
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-medium">{`${c.firstName} ${c.lastName}`.trim()}</p>
                      <p className="truncate text-[13px] text-sand-600">
                        {c.title} · {label(c.category)}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    {c.nextAction && (
                      <span className={cn("text-[13px]", late ? "font-medium text-danger" : "text-sand-500")}>
                        {c.nextAction}
                        {c.nextActionAt && ` · ${relative(c.nextActionAt)}`}
                      </span>
                    )}
                    {c.priority !== "normal" && <StatusBadge value={c.priority} />}
                    <StatusBadge value={c.status} />
                    <span className="text-[13px] text-sand-500">{c.assigneeName ?? <span className="text-warning">Unassigned</span>}</span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
