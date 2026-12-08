import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { FilterTabs } from "@/components/app/filters";
import { servingTabs } from "@/components/serving/tabs";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { requireOrgPage } from "@/server/authz/context";
import { listTeams, longDate, upcomingRotas } from "@/server/services/serving";

export const metadata: Metadata = { title: "Serving" };

export default async function ServingPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.canAny("serving.view", "serving.manage")) return <AccessDenied what="rotas" />;
  const [rows, teams] = await Promise.all([upcomingRotas(ctx), listTeams(ctx)]);
  const byDate = new Map<string, typeof rows>();
  for (const r of rows) byDate.set(r.date, [...(byDate.get(r.date) ?? []), r]);
  const positions = teams.reduce((n, t) => n + t.positions.length, 0);
  return (
    <div className="animate-rise">
      <PageHeader title="Serving" description="Who's serving at each service, who still needs to answer, and the order of service." />
      <div className="mb-6">
        <FilterTabs label="Serving" items={servingTabs(org)} active="rota" />
      </div>
      {!positions ? (
        <EmptyState
          title="Set up your serving teams first"
          description="Add teams like Ushers, Choir and Media, the positions each needs filled, and the people on each team. Then schedule them here."
          action={
            <Link href={`/w/${org}/serving/teams`} className="text-sm font-medium text-emerald-700 hover:underline">
              Go to Teams
            </Link>
          }
        />
      ) : !rows.length ? (
        <EmptyState title="No services set up" description="Add your weekly services under Attendance → Services, and they'll appear here." />
      ) : (
        <div className="flex flex-col gap-6">
          {[...byDate].map(([date, list]) => (
            <section key={date}>
              <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-sand-500">{longDate(date)}</h2>
              <Card className="divide-y divide-sand-100">
                {list.map((r) => {
                  const open = Math.max(r.needed - r.accepted - r.pending, 0);
                  return (
                    <Link
                      key={r.serviceId}
                      href={`/w/${org}/serving/${r.serviceId}/${r.date}`}
                      className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 transition-colors hover:bg-sand-50"
                      aria-label={`${r.serviceName}, ${longDate(r.date)}`}
                    >
                      <div className="min-w-40 flex-1">
                        <p className="font-medium">{r.serviceName}</p>
                        <p className="text-[13px] text-sand-500">
                          {r.time ?? "No time set"} · {r.planItems ? `${r.planItems} item${r.planItems === 1 ? "" : "s"} in the order of service` : "No order of service yet"}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[13px]">
                        <span className="tabular text-sand-700">
                          {r.accepted} of {r.needed} confirmed
                        </span>
                        {r.pending > 0 && <Badge tone="info">{r.pending} waiting</Badge>}
                        {r.declined > 0 && <Badge tone="warning">{r.declined} can&apos;t</Badge>}
                        {open > 0 ? <Badge tone="danger">{open} to fill</Badge> : r.needed > 0 && r.accepted >= r.needed ? <Badge tone="emerald">Full</Badge> : null}
                      </div>
                      <ChevronRight className="size-4 text-sand-400" />
                    </Link>
                  );
                })}
              </Card>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
