import { ChevronLeft, ClipboardList, MessageCircle, Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/app/access-denied";
import { AddMembersButton, AttendanceButton, EditGroupButton, RemoveMemberButton } from "@/components/groups/group-forms";
import { Avatar, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/primitives";
import { toWhatsAppNumber, whatsAppLink } from "@/lib/phone";
import { cn, formatDate, plural } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { NotFoundError } from "@/server/errors";
import { label } from "@/lib/constants";
import { listGroupReports } from "@/server/services/group-reports";
import { getGroup, kindOptions } from "@/server/services/groups";
import { Button } from "@/components/ui/button";
import { formatDayMonth } from "@/lib/dates";
import { listAssignableTeam } from "@/server/services/people";

export default async function GroupPage({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org, id } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.canAny("groups.view", "groups.manage")) return <AccessDenied what="groups" />;
  let data;
  try {
    data = await getGroup(ctx, id);
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
  const [team, reports] = await Promise.all([data.canLead ? listAssignableTeam(ctx) : [], listGroupReports(ctx, id)]);
  const { group: g, members, meetings } = data;
  const profile = ctx.can("people.view");

  return (
    <div className="animate-rise">
      <Link href={`/w/${org}/groups`} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> Groups
      </Link>
      <PageHeader
        title={g.name}
        eyebrow={label(g.kind)}
        description={[g.category, [g.meetingDay, g.meetingTime].filter(Boolean).join(" "), g.location].filter(Boolean).join(" · ") || undefined}
        actions={
          data.canLead ? (
            <>
              <EditGroupButton slug={org} id={id} team={team} defaults={g} canChangeLeaders={data.canChangeLeaders} kinds={kindOptions(ctx, g.kind)} />
              {profile && <AddMembersButton slug={org} id={id} />}
              <Button asChild>
                <Link href={`/w/${org}/groups/${id}/report`}>
                  <ClipboardList /> Weekly report
                </Link>
              </Button>
              {members.length > 0 && <AttendanceButton slug={org} id={id} members={members} />}
            </>
          ) : null
        }
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card>
          <CardHeader title="Members" description={plural(members.length, "person", "people")} />
          {members.length === 0 ? (
            <EmptyState icon={<Users />} title="No members yet" description="Add people so you can keep track of who's connected." />
          ) : (
            <ul className="divide-y divide-sand-100 pb-2">
              {members.map((m) => {
                const name = `${m.firstName} ${m.lastName}`.trim();
                const drifting = meetings.length >= 2 && m.attended === 0;
                return (
                  <li key={m.personId} className="flex items-center gap-3 px-5 py-3">
                    <Avatar name={name} size="sm" />
                    <div className="min-w-0 flex-1">
                      {profile ? (
                        <Link href={`/w/${org}/people/${m.personId}`} className="block truncate text-sm font-medium hover:underline">
                          {name}
                        </Link>
                      ) : (
                        <p className="truncate text-sm font-medium">{name}</p>
                      )}
                      <p className={cn("truncate text-xs", drifting ? "text-warning" : "text-sand-500")}>
                        {drifting ? "Hasn't been at recent meetings — may need a check-in" : m.lastAttended ? `Last attended ${formatDate(m.lastAttended, { short: true })}` : "No attendance yet"}
                      </p>
                    </div>
                    {toWhatsAppNumber(m.phone, ctx.org.country, ctx.org.timezone) && (
                      <a href={whatsAppLink(toWhatsAppNumber(m.phone, ctx.org.country, ctx.org.timezone)!)} target="_blank" rel="noopener noreferrer" className="grid size-8 place-items-center rounded-md text-sand-500 hover:bg-sand-100" aria-label={`WhatsApp ${name}`}>
                        <MessageCircle className="size-4" />
                      </a>
                    )}
                    {data.canLead && <RemoveMemberButton slug={org} id={id} personId={m.personId} name={name} />}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader title="Leaders" />
            <dl className="flex flex-col gap-3 px-5 pb-5 text-sm">
              <div>
                <dt className="text-xs text-sand-500">Leader</dt>
                <dd>{data.leaderName ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-sand-500">Assistant</dt>
                <dd>{data.assistantName ?? "—"}</dd>
              </div>
            </dl>
          </Card>
          <Card>
            <CardHeader title="Weekly reports" />
            {reports.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-sand-500">No reports sent yet.</p>
            ) : (
              <ul className="flex flex-col gap-2.5 px-5 pb-5">
                {reports.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 text-sm">
                    {data.canLead ? (
                      <Link href={`/w/${org}/groups/${id}/report?date=${r.meetingDate}`} className="hover:underline">
                        {formatDayMonth(r.meetingDate)}
                      </Link>
                    ) : (
                      <span>{formatDayMonth(r.meetingDate)}</span>
                    )}
                    <span className="text-sand-500 tabular">{r.met ? `${r.present} present · ${plural(r.visitors.length, "visitor")}` : "Didn't meet"}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader title="Recent meetings" />
            {meetings.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-sand-500">No attendance recorded yet.</p>
            ) : (
              <ul className="flex flex-col gap-2.5 px-5 pb-5">
                {meetings.map((m) => (
                  <li key={m.date} className="flex items-center justify-between text-sm">
                    <span>{formatDate(m.date)}</span>
                    <span className="text-sand-500 tabular">
                      {m.present} present
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {g.description && (
            <Card className="p-5 text-sm text-sand-700">
              <p>{g.description}</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
