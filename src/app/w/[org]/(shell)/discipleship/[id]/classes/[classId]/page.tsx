import { BookOpen, CalendarDays, ChevronLeft, MapPin, UserRound } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/app/access-denied";
import { ClassRoll, DeleteClassButton, EditClassButton } from "@/components/discipleship/classes";
import { Card, CardHeader, PageHeader } from "@/components/ui/primitives";
import { toLocalInput } from "@/lib/dates";
import { formatDateTime } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { NotFoundError } from "@/server/errors";
import { getPathway } from "@/server/services/discipleship";
import { getClass } from "@/server/services/discipleship-classes";
import { listAssignableTeam } from "@/server/services/people";

export const metadata = { title: "Class" };

export default async function ClassPage({ params }: { params: Promise<{ org: string; id: string; classId: string }> }) {
  const { org, id, classId } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("discipleship.view")) return <AccessDenied what="discipleship" />;
  let data;
  try {
    data = await getClass(ctx, classId);
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
  const { session, pathwayName, leaderName, step, roster } = data;
  if (session.pathwayId !== id) notFound();
  const canManage = ctx.can("discipleship.manage");
  const [team, pathway] = canManage ? await Promise.all([listAssignableTeam(ctx), getPathway(ctx, id)]) : [[], null];
  const present = roster.filter((r) => r.present).length;
  const tz = ctx.org.timezone;

  return (
    <div className="animate-rise">
      <Link href={`/w/${org}/discipleship/${id}`} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> {pathwayName}
      </Link>
      <PageHeader
        title={session.title}
        description={formatDateTime(session.startsAt, tz)}
        actions={
          canManage && (
            <>
              <EditClassButton
                slug={org}
                pathwayId={id}
                sessionId={session.id}
                team={team}
                steps={pathway?.steps ?? []}
                values={{ title: session.title, startsAt: toLocalInput(session.startsAt, tz), location: session.location, leaderId: session.leaderId, stepId: session.stepId }}
              />
              <DeleteClassButton slug={org} pathwayId={id} sessionId={session.id} title={session.title} present={present} />
            </>
          )
        }
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card className="px-5 pt-4 pb-5">
          <h2 className="mb-3 text-[15px] font-semibold">Attendance</h2>
          <ClassRoll
            slug={org}
            pathwayId={id}
            sessionId={session.id}
            canEdit={ctx.can("discipleship.create")}
            step={step}
            roster={roster.map((r) => ({ personId: r.personId, name: `${r.firstName} ${r.lastName}`.trim(), present: r.present, stepDone: r.stepDone, withdrawn: r.status === "withdrawn" }))}
          />
        </Card>
        <Card>
          <CardHeader title="Details" />
          <dl className="flex flex-col gap-3 px-5 pb-5 text-sm">
            <div className="flex gap-2.5">
              <CalendarDays className="mt-0.5 size-4 shrink-0 text-sand-400" />
              <dd>{formatDateTime(session.startsAt, tz)}</dd>
            </div>
            <div className="flex gap-2.5">
              <MapPin className="mt-0.5 size-4 shrink-0 text-sand-400" />
              <dd className={session.location ? "" : "text-sand-500"}>{session.location ?? "No place set"}</dd>
            </div>
            <div className="flex gap-2.5">
              <UserRound className="mt-0.5 size-4 shrink-0 text-sand-400" />
              <dd className={leaderName ? "" : "text-sand-500"}>{leaderName ?? "No leader set"}</dd>
            </div>
            <div className="flex gap-2.5">
              <BookOpen className="mt-0.5 size-4 shrink-0 text-sand-400" />
              <dd className={step ? "" : "text-sand-500"}>{step ? `Covers “${step.title}”` : "Not linked to a step"}</dd>
            </div>
          </dl>
          <p className="border-t border-sand-100 px-5 py-3 text-[12px] text-sand-500">The leader and participants&apos; mentors get a reminder the day before.</p>
        </Card>
      </div>
    </div>
  );
}
