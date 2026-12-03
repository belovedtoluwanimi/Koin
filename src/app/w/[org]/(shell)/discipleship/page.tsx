import { BookOpen, CalendarDays, Plus, Sprout } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { Button } from "@/components/ui/button";
import { Avatar, Card, CardHeader, EmptyState, PageHeader, Stat } from "@/components/ui/primitives";
import { formatDateTime, plural, relative } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { discipleshipOverview, listPathways } from "@/server/services/discipleship";

export const metadata = { title: "Discipleship" };

export default async function DiscipleshipPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("discipleship.view")) return <AccessDenied what="discipleship" />;
  const base = `/w/${org}/discipleship`;
  const [overview, pathways] = await Promise.all([discipleshipOverview(ctx), listPathways(ctx)]);
  const main = [...pathways].filter((p) => p.isActive && p.active > 0).sort((a, b) => b.active - a.active)[0];

  return (
    <div className="animate-rise">
      <PageHeader
        title="Discipleship"
        description={main ? `${plural(main.active, "person is", "people are")} currently moving through ${main.name}.` : "Turn new believers into intentional discipleship journeys."}
        actions={
          ctx.can("discipleship.manage") ? (
            <Button asChild>
              <Link href={`${base}/new`}>
                <Plus /> New pathway
              </Link>
            </Button>
          ) : null
        }
      />
      <Card className="mb-6 grid grid-cols-2 gap-6 p-5 sm:grid-cols-4">
        <Stat label="Active participants" value={overview.active} />
        <Stat label="Completed pathways" value={overview.completed} />
        <Stat label="May need encouragement" value={overview.behindCount} hint={`No step in ${overview.stallDays} days`} />
        <Stat label="Upcoming classes" value={overview.upcoming.length} />
      </Card>
      <p className="mb-6 text-[13px] text-sand-500">
        Progress here helps your team walk alongside people. It is an organisational tool — never a measure of anyone&apos;s relationship with God.
      </p>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-labelledby="pathways">
          <h2 id="pathways" className="mb-3 text-[13px] font-semibold uppercase tracking-[0.08em] text-sand-500">
            Pathways
          </h2>
          {pathways.length === 0 ? (
            <Card>
              <EmptyState icon={<Sprout />} title="No pathways yet" description="Create a pathway like Foundations to guide new believers step by step." />
            </Card>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {pathways.map((p) => (
                <li key={p.id}>
                  <Link href={`${base}/${p.id}`} className="flex h-full flex-col rounded-lg border border-sand-200 bg-surface p-5 shadow-card transition-shadow hover:shadow-pop">
                    <div className="mb-3 grid size-9 place-items-center rounded-md bg-emerald-50 text-emerald-700">
                      <BookOpen className="size-4" />
                    </div>
                    <h3 className="text-[15px] font-semibold">{p.name}</h3>
                    {p.description && <p className="mt-1 line-clamp-2 text-[13px] text-sand-600">{p.description}</p>}
                    <p className="mt-auto pt-4 text-xs text-sand-500">
                      {plural(p.steps, "step")} · {p.active} active · {p.completed} completed
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader title="May need encouragement" description="Active participants without recent progress" />
            {overview.behind.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-sand-500">Everyone is moving along.</p>
            ) : (
              <ul className="divide-y divide-sand-100 pb-2">
                {overview.behind.slice(0, 8).map((b) => (
                  <li key={b.id}>
                    <Link href={`${base}/${b.pathwayId}`} className="flex items-center gap-3 px-5 py-3 hover:bg-sand-50">
                      <Avatar name={`${b.firstName} ${b.lastName}`} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{`${b.firstName} ${b.lastName}`}</p>
                        <p className="truncate text-xs text-sand-500">
                          {b.pathway} · last step {relative(b.since)}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader title="Upcoming classes" />
            {overview.upcoming.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-sand-500">No classes scheduled.</p>
            ) : (
              <ul className="divide-y divide-sand-100 pb-2">
                {overview.upcoming.map((s) => (
                  <li key={s.id} className="flex items-start gap-3 px-5 py-3">
                    <CalendarDays className="mt-0.5 size-4 shrink-0 text-sand-400" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{s.title}</p>
                      <p className="text-xs text-sand-500">
                        {formatDateTime(s.startsAt, ctx.org.timezone)}
                        {s.location && ` · ${s.location}`}
                        {s.leaderName && ` · ${s.leaderName}`}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {overview.mentors.length > 0 && (
            <Card>
              <CardHeader title="Mentors" />
              <ul className="flex flex-col gap-3 px-5 pb-5">
                {overview.mentors.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 text-sm">
                    <Avatar name={m.name} size="xs" />
                    <span className="flex-1">{m.name}</span>
                    <span className="text-xs text-sand-500">{plural(m.n, "person", "people")}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
