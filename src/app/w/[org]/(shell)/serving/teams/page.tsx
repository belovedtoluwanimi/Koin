import type { Metadata } from "next";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { FilterTabs } from "@/components/app/filters";
import { AddMembers, DeletePosition, PositionForm, RemoveMember, TeamButton } from "@/components/serving/serving";
import { servingTabs } from "@/components/serving/tabs";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { requireOrgPage } from "@/server/authz/context";
import { listAssignableTeam } from "@/server/services/people";
import { listTeams } from "@/server/services/serving";

export const metadata: Metadata = { title: "Serving teams" };

export default async function ServingTeamsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.canAny("serving.view", "serving.manage")) return <AccessDenied what="rotas" />;
  const manage = ctx.can("serving.manage");
  const [teams, leaders] = await Promise.all([listTeams(ctx, { includeInactive: manage }), manage ? listAssignableTeam(ctx) : []]);
  return (
    <div className="animate-rise">
      <PageHeader title="Serving" description="Your serving teams, the positions each one fills every service, and who is on each team." actions={manage && <TeamButton slug={org} leaders={leaders} />} />
      <div className="mb-6">
        <FilterTabs label="Serving" items={servingTabs(org)} active="teams" />
      </div>
      {!teams.length ? (
        <EmptyState title="No serving teams yet" description={manage ? "Start with a team like Ushers, then add its positions and people." : "Ask a pastor or administrator to set up the serving teams."} />
      ) : (
        <div className="grid gap-5 xl:grid-cols-2">
          {teams.map((t) => (
            <Card key={t.id} className="flex flex-col gap-5 p-5" aria-label={t.name}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="flex items-center gap-2 text-[17px] font-semibold">
                    {t.name}
                    {!t.isActive && <Badge>Archived</Badge>}
                  </h2>
                  <p className="text-[13px] text-sand-500">
                    {t.leaderName ? `Led by ${t.leaderName}` : "No leader set"}
                    {t.description ? ` · ${t.description}` : ""}
                  </p>
                </div>
                {manage && <TeamButton slug={org} leaders={leaders} team={t} />}
              </div>

              <section>
                <h3 className="mb-2 text-[13px] font-semibold text-sand-700">Positions each service</h3>
                {t.positions.length ? (
                  <ul className="mb-3 divide-y divide-sand-100 rounded-md border border-sand-200">
                    {t.positions.map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-1.5 text-sm">
                        <span>
                          {p.name} <span className="text-sand-500">× {p.needed}</span>
                        </span>
                        {t.canSchedule && <DeletePosition slug={org} id={p.id} name={p.name} />}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mb-3 text-[13px] text-sand-500">No positions yet.</p>
                )}
                {t.canSchedule && <PositionForm slug={org} teamId={t.id} />}
              </section>

              <section>
                <h3 className="mb-2 text-[13px] font-semibold text-sand-700">People ({t.members.length})</h3>
                {t.members.length > 0 && (
                  <ul className="mb-3 flex flex-wrap gap-1.5">
                    {t.members.map((m) => (
                      <li key={m.id} className="flex items-center gap-0.5 rounded-full border border-sand-200 bg-sand-50 py-0.5 pr-0.5 pl-3 text-[13px]">
                        <Link href={`/w/${org}/people/${m.id}`} className="hover:underline">
                          {m.name}
                        </Link>
                        {t.canSchedule && <RemoveMember slug={org} teamId={t.id} personId={m.id} name={m.name} />}
                      </li>
                    ))}
                  </ul>
                )}
                {t.canSchedule && <AddMembers slug={org} teamId={t.id} />}
              </section>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
