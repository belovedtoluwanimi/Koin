import { ChevronLeft, Lock, Phone } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/app/access-denied";
import { StatusBadge } from "@/components/app/status";
import { CaseActions, NoteForm, UpdateCaseForm } from "@/components/care/case-forms";
import { Button } from "@/components/ui/button";
import { Avatar, Badge, Card, CardHeader } from "@/components/ui/primitives";
import { label } from "@/lib/constants";
import { cn, formatDate, formatDateTime, relative } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { NotFoundError } from "@/server/errors";
import { getCase } from "@/server/services/care";
import { caseAppointments, careTeam, presentAppointments } from "@/server/services/care-appointments";
import { AppointmentItem, BookAppointmentButton } from "@/components/care/appointments";
import { toWhatsAppNumber } from "@/lib/phone";
import { listAssignableTeam } from "@/server/services/people";

export const metadata = { title: "Care case" };

export default async function CasePage({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org, id } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.canAny("care.view", "care.view_all")) return <AccessDenied what="care" />;
  let data;
  try {
    data = await getCase(ctx, id);
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
  const c = data.case;
  const resolved = c.status === "resolved";
  const canEdit = ctx.can("care.edit");
  const [team, counsellors, appts] = await Promise.all([listAssignableTeam(ctx), canEdit ? careTeam(ctx) : [], caseAppointments(ctx, c.id)]);
  const present = (rows: typeof appts.upcoming) =>
    presentAppointments(rows, {
      timezone: ctx.org.timezone,
      churchName: ctx.org.name,
      firstName: data.person.firstName,
      waNumber: toWhatsAppNumber(data.person.phone, ctx.org.country, ctx.org.timezone),
    });
  const upcoming = present(appts.upcoming);
  const past = present(appts.past);
  const counsellorDefault = counsellors.some((m) => m.id === ctx.userId) ? ctx.userId : counsellors.some((m) => m.id === c.assignedToId) ? c.assignedToId : null;

  return (
    <div className="animate-rise">
      <Link href={`/w/${org}/care`} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> Care
      </Link>
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-center gap-4">
          <Avatar name={data.person.name} size="lg" />
          <div>
            <h1 className="text-[24px] font-semibold tracking-tight sm:text-[28px]">{c.title}</h1>
            <p className="mt-1 text-[15px] text-sand-600">
              {ctx.can("people.view") ? (
                <Link href={`/w/${org}/people/${data.person.id}`} className="hover:underline">
                  {data.person.name}
                </Link>
              ) : (
                data.person.name
              )}{" "}
              · {label(c.category)} · opened {formatDate(c.createdAt)}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <StatusBadge value={c.status} />
              <StatusBadge value={c.priority} />
              {c.escalatedAt && <Badge tone="warning">Escalated to {c.escalatedToName}</Badge>}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {data.person.phone && (
            <Button variant="secondary" asChild>
              <a href={`tel:${data.person.phone}`}>
                <Phone /> Call
              </a>
            </Button>
          )}
          <CaseActions slug={org} caseId={c.id} resolved={resolved} team={team} current={c.assignedToId} canAssign={ctx.can("care.assign")} canEdit={ctx.can("care.edit")} />
        </div>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader title="Notes" description={data.canPrivate ? "Private pastoral notes are marked with a lock." : undefined} />
          <div className="flex flex-col gap-5 px-5 pb-5">
            {!resolved && ctx.can("care.edit") && <NoteForm slug={org} caseId={c.id} canPrivate={data.canPrivate} />}
            {data.hiddenPrivateNotes > 0 && (
              <p className="flex items-center gap-2 rounded-md bg-sand-100 px-3 py-2.5 text-[13px] text-sand-600">
                <Lock className="size-3.5" />
                {data.hiddenPrivateNotes} private pastoral {data.hiddenPrivateNotes === 1 ? "note is" : "notes are"} restricted to pastoral leaders.
              </p>
            )}
            {data.notes.length === 0 ? (
              <p className="text-sm text-sand-500">No notes yet.</p>
            ) : (
              <ol className="flex flex-col gap-3">
                {data.notes.map((n) => (
                  <li key={n.id} className={cn("rounded-lg border p-4", n.isPrivate ? "border-ink/10 bg-ivory" : "border-sand-200")}>
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-xs text-sand-500">
                      <span>
                        {n.authorName ?? "Team member"} · <time title={formatDateTime(n.createdAt, ctx.org.timezone)}>{relative(n.createdAt)}</time>
                      </span>
                      {n.isPrivate && (
                        <span className="flex items-center gap-1 font-medium text-ink">
                          <Lock className="size-3" /> Private
                        </span>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{n.body}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </Card>

        <div className="flex flex-col gap-6">
          <Card id="appointments">
            <CardHeader
              title="Appointments"
              action={
                !resolved && canEdit ? (
                  <BookAppointmentButton slug={org} caseId={c.id} team={counsellors} defaults={{ startsAt: "", durationMinutes: 60, mode: "in_person", location: null, counsellorId: counsellorDefault }} />
                ) : undefined
              }
            />
            <div className="flex flex-col gap-3 px-5 pb-5">
              {upcoming.length === 0 && past.length === 0 ? (
                <p className="text-sm text-sand-500">No appointments yet.</p>
              ) : (
                <>
                  {upcoming.length > 0 && (
                    <ul className="flex flex-col gap-2" aria-label="Upcoming appointments">
                      {upcoming.map((a) => (
                        <AppointmentItem key={a.id} slug={org} caseId={c.id} a={a} team={counsellors} canEdit={canEdit} />
                      ))}
                    </ul>
                  )}
                  {past.length > 0 && (
                    <details open={upcoming.length === 0 || past.some((a) => a.status === "scheduled")}>
                      <summary className="cursor-pointer text-[13px] font-medium text-sand-600">Earlier ({past.length})</summary>
                      <ul className="mt-2 flex flex-col gap-2" aria-label="Earlier appointments">
                        {past.map((a) => (
                          <AppointmentItem key={a.id} slug={org} caseId={c.id} a={a} team={counsellors} canEdit={canEdit} />
                        ))}
                      </ul>
                    </details>
                  )}
                </>
              )}
            </div>
          </Card>
          <Card>
            <CardHeader title="Details" />
            <dl className="flex flex-col gap-3.5 px-5 pb-5 text-sm">
              <div>
                <dt className="text-xs text-sand-500">Assigned to</dt>
                <dd className="mt-0.5">{c.assigneeName ?? <span className="text-warning">Unassigned</span>}</dd>
              </div>
              <div>
                <dt className="text-xs text-sand-500">Next action</dt>
                <dd className="mt-0.5">
                  {c.nextAction ?? "—"}
                  {c.nextActionAt && <span className="text-sand-500"> · {formatDateTime(c.nextActionAt, ctx.org.timezone)}</span>}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-sand-500">Opened by</dt>
                <dd className="mt-0.5">{c.openedByName ?? "—"}</dd>
              </div>
              {resolved && (
                <div>
                  <dt className="text-xs text-sand-500">Resolution</dt>
                  <dd className="mt-0.5">
                    {c.resolutionSummary ?? "Resolved"} <span className="text-sand-500">· {formatDate(c.resolvedAt)}</span>
                  </dd>
                </div>
              )}
            </dl>
          </Card>
          {!resolved && ctx.can("care.edit") && (
            <Card>
              <CardHeader title="Update" />
              <div className="px-5 pb-5">
                <UpdateCaseForm slug={org} caseId={c.id} status={c.status} priority={c.priority} nextAction={c.nextAction} nextActionAt={c.nextActionAt} />
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
