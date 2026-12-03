import { CalendarDays, ChevronLeft, ExternalLink, Pencil, Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/app/access-denied";
import { EnrolButton, ParticipantList, ScheduleButton } from "@/components/discipleship/participants";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/primitives";
import { formatDateTime, plural } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { NotFoundError } from "@/server/errors";
import { getPathway } from "@/server/services/discipleship";
import { listAssignableTeam } from "@/server/services/people";

export default async function PathwayPage({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org, id } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("discipleship.view")) return <AccessDenied what="discipleship" />;
  let data;
  try {
    data = await getPathway(ctx, id);
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
  const team = await listAssignableTeam(ctx);
  const { pathway, steps, participants, sessions } = data;
  const active = participants.filter((p) => p.status === "active").length;
  const canEdit = ctx.can("discipleship.create");

  return (
    <div className="animate-rise">
      <Link href={`/w/${org}/discipleship`} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> Discipleship
      </Link>
      <PageHeader
        title={pathway.name}
        description={pathway.description ?? `${plural(steps.length, "step")} · ${active} active participants`}
        actions={
          <>
            {ctx.can("discipleship.manage") && (
              <>
                <Button variant="secondary" asChild>
                  <Link href={`/w/${org}/discipleship/${id}/edit`}>
                    <Pencil /> Edit
                  </Link>
                </Button>
                <ScheduleButton slug={org} pathwayId={id} team={team} />
              </>
            )}
            {canEdit && <EnrolButton slug={org} pathwayId={id} team={team} />}
          </>
        }
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <CardHeader title="Participants" description={canEdit ? "Tap a step to record it as completed." : undefined} />
          <div className="px-5 pb-2">
            {participants.length === 0 ? (
              <EmptyState icon={<Users />} title="No one has started yet" description="Enrol people to begin walking with them through this pathway." />
            ) : (
              <ParticipantList slug={org} pathwayId={id} participants={participants} steps={steps} canEdit={canEdit} profile={ctx.can("people.view")} />
            )}
          </div>
        </Card>
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader title="Steps" />
            <ol className="flex flex-col gap-3 px-5 pb-5">
              {steps.map((s, i) => (
                <li key={s.id} className="flex gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-sand-100 text-xs font-semibold text-sand-600 tabular">{i + 1}</span>
                  <div className="min-w-0 pt-0.5">
                    <p className="text-sm font-medium">{s.title}</p>
                    {s.description && <p className="text-[13px] text-sand-600">{s.description}</p>}
                    {s.resourceUrl && (
                      <a href={s.resourceUrl} target="_blank" rel="noopener noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-[13px] text-emerald-700 hover:underline">
                        Resource <ExternalLink className="size-3" />
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
          <Card>
            <CardHeader title="Classes" />
            {sessions.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-sand-500">No upcoming classes.</p>
            ) : (
              <ul className="flex flex-col gap-3 px-5 pb-5">
                {sessions.map((s) => (
                  <li key={s.id} className="flex gap-3 text-sm">
                    <CalendarDays className="mt-0.5 size-4 shrink-0 text-sand-400" />
                    <div>
                      <p className="font-medium">{s.title}</p>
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
        </div>
      </div>
    </div>
  );
}
