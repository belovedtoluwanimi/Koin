import { CalendarDays, ChevronLeft, Globe, MapPin, ScanLine, Ticket, Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/app/access-denied";
import { StatusBadge } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { AddRegistrationButton, CopyLinkButton, DeleteEventButton, EditEventButton, RegistrationActions } from "@/components/events/event-forms";
import { Avatar, Badge, Card, CardHeader, EmptyState, PageHeader, Progress } from "@/components/ui/primitives";
import { label } from "@/lib/constants";
import { formatMoney } from "@/lib/money";
import { formatInZone, toLocalInput } from "@/lib/dates";
import { cn, plural } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { appUrl } from "@/server/email";
import { NotFoundError } from "@/server/errors";
import { getEvent } from "@/server/services/events";

export default async function EventPage({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org, id } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.canAny("events.view", "events.manage")) return <AccessDenied what="events" />;
  let data;
  try {
    data = await getEvent(ctx, id);
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
  const { event: e, registrations, stats } = data;
  const tz = ctx.org.timezone;
  const manage = ctx.can("events.manage");
  const profiles = ctx.can("people.view");
  const full = e.capacity !== null && stats.places >= e.capacity;
  const publicUrl = appUrl(`/c/${org}/events/${e.id}`);
  const when = `${formatInZone(e.startsAt, tz, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · ${formatInZone(e.startsAt, tz, { hour: "numeric", minute: "2-digit" })}${e.endsAt ? `–${formatInZone(e.endsAt, tz, { hour: "numeric", minute: "2-digit" })}` : ""}`;

  return (
    <div className="animate-rise">
      <Link href={`/w/${org}/events`} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> Events
      </Link>
      <PageHeader
        title={e.title}
        description={when}
        actions={
          manage ? (
            <>
              <Button asChild variant="secondary">
                <Link href={`/w/${org}/events/${e.id}/check-in`}>
                  <ScanLine /> Check-in
                </Link>
              </Button>
              {profiles && <AddRegistrationButton slug={org} id={e.id} disabled={full} />}
              <EditEventButton
                slug={org}
                id={e.id}
                defaults={{
                  title: e.title,
                  description: e.description,
                  startsAt: toLocalInput(e.startsAt, tz),
                  endsAt: toLocalInput(e.endsAt, tz),
                  location: e.location,
                  capacity: e.capacity,
                  isPublic: e.isPublic,
                  registrationOpen: e.registrationOpen,
                  price: e.priceMinor ? String(e.priceMinor / 100) : "",
                  waitlist: e.waitlist,
                }}
              />
              <DeleteEventButton slug={org} id={e.id} title={e.title} />
            </>
          ) : null
        }
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <CardHeader
            title="Registrations"
            description={`${plural(stats.registered, "person", "people")} · ${plural(stats.places, "place")} taken${stats.attended ? ` · ${stats.attended} checked in` : ""}${stats.awaitingPayment ? ` · ${stats.awaitingPayment} awaiting payment` : ""}${stats.waitlisted ? ` · ${stats.waitlisted} on the waiting list` : ""}`}
          />
          {registrations.length === 0 ? (
            <EmptyState icon={<Users />} title="No registrations yet" description={e.isPublic ? "Share the registration link on WhatsApp or your church's social media." : "Register people from your directory."} />
          ) : (
            <ul className="divide-y divide-sand-100 pb-2">
              {registrations.map((r) => {
                const name = `${r.firstName} ${r.lastName}`.trim();
                return (
                  <li key={r.id} className={cn("flex flex-wrap items-center gap-3 px-5 py-3", r.status === "cancelled" && "opacity-60")}>
                    <Avatar name={name} size="sm" />
                    <div className="min-w-0 flex-1">
                      {profiles ? (
                        <Link href={`/w/${org}/people/${r.personId}`} className="block truncate text-sm font-medium hover:underline">
                          {name}
                        </Link>
                      ) : (
                        <p className="truncate text-sm font-medium">{name}</p>
                      )}
                      <p className="truncate text-xs text-sand-500">
                        {r.guests ? `+${plural(r.guests, "guest")} · ` : ""}
                        {label(r.source)}
                        {r.phone ? ` · ${r.phone}` : ""}
                        {r.amountPaidMinor ? ` · paid ${formatMoney(r.amountPaidMinor, e.currency)}` : ""}
                        {r.ticketCode ? ` · ${r.ticketCode}` : ""}
                      </p>
                    </div>
                    <StatusBadge value={r.status} />
                    {manage && <RegistrationActions slug={org} eventId={e.id} registrationId={r.id} status={r.status} name={name} />}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <div className="flex flex-col gap-6">
          <Card className="p-5">
            <dl className="flex flex-col gap-3 text-sm">
              <div className="flex items-start gap-2.5">
                <CalendarDays className="mt-0.5 size-4 shrink-0 text-sand-400" />
                <dd>{when}</dd>
              </div>
              {e.location && (
                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-sand-400" />
                  <dd>{e.location}</dd>
                </div>
              )}
              <div>
                <dt className="mb-1.5 flex justify-between text-xs text-sand-500">
                  <span>Capacity</span>
                  <span className="tabular">{e.capacity === null ? "No limit" : `${stats.places} / ${e.capacity}`}</span>
                </dt>
                {e.capacity !== null && <Progress value={(stats.places / e.capacity) * 100} label="Capacity used" />}
              </div>
              {e.priceMinor ? (
                <div className="flex items-start gap-2.5" data-testid="event-tickets">
                  <Ticket className="mt-0.5 size-4 shrink-0 text-sand-400" />
                  <dd>
                    {formatMoney(e.priceMinor, e.currency)} a place
                    {ctx.can("giving.view") && <span className="block text-xs text-sand-500">{formatMoney(stats.paidMinor, e.currency)} paid so far</span>}
                  </dd>
                </div>
              ) : null}
              <div className="flex flex-wrap gap-1.5">
                {e.isPublic ? (
                  <Badge tone="info">
                    <Globe className="size-3" /> Public
                  </Badge>
                ) : (
                  <Badge>Internal</Badge>
                )}
                {e.registrationOpen ? <Badge tone="emerald">Registration open</Badge> : <Badge>Registration closed</Badge>}
                {full && <Badge tone="warning">Full</Badge>}
                {e.waitlist && <Badge tone="info">Waiting list</Badge>}
              </div>
            </dl>
            {e.description && <p className="mt-4 border-t border-sand-100 pt-4 text-sm whitespace-pre-line text-sand-700">{e.description}</p>}
          </Card>
          {e.isPublic && (
            <Card>
              <CardHeader title="Registration link" description="Anyone can register here — new people are welcomed into follow-up." />
              <div className="flex flex-col gap-3 px-5 pb-5">
                <code className="block truncate rounded-md bg-sand-100 px-3 py-2 text-xs text-sand-700">{publicUrl}</code>
                <div className="flex gap-2">
                  <CopyLinkButton url={publicUrl} />
                  <a href={publicUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center rounded-sm px-3 text-[13px] font-medium text-emerald-700 hover:underline">
                    Open
                  </a>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
