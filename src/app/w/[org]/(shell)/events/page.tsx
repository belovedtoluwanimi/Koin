import { CalendarDays, Globe, MapPin } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { FilterTabs } from "@/components/app/filters";
import { NewEventButton } from "@/components/events/event-forms";
import { Badge, Card, EmptyState, PageHeader, Progress } from "@/components/ui/primitives";
import { formatInZone } from "@/lib/dates";
import { plural } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { listEvents } from "@/server/services/events";

export const metadata = { title: "Events" };

export default async function EventsPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ scope?: string }> }) {
  const { org } = await params;
  const { scope } = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.canAny("events.view", "events.manage")) return <AccessDenied what="events" />;
  const past = scope === "past";
  const list = await listEvents(ctx, past ? "past" : "upcoming");
  const tz = ctx.org.timezone;
  const base = `/w/${org}/events`;

  return (
    <div className="animate-rise">
      <PageHeader
        title="Events"
        description="Conferences, dinners, outreaches and retreats — with registration that works on any phone."
        actions={ctx.can("events.manage") ? <NewEventButton slug={org} /> : null}
      />
      <div className="mb-5">
        <FilterTabs
          label="Event timeframe"
          active={past ? "past" : "upcoming"}
          items={[
            { key: "upcoming", label: "Upcoming", href: base },
            { key: "past", label: "Past", href: `${base}?scope=past` },
          ]}
        />
      </div>
      {list.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CalendarDays />}
            title={past ? "No past events yet" : "No upcoming events"}
            description={past ? "Events you've held will be listed here with their attendance." : "Create an event and share its registration link on WhatsApp."}
            action={!past && ctx.can("events.manage") ? <NewEventButton slug={org} /> : null}
          />
        </Card>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.map((e) => {
            const full = e.capacity !== null && e.places >= e.capacity;
            return (
              <li key={e.id}>
                <Link href={`${base}/${e.id}`} className="flex h-full gap-4 rounded-lg border border-sand-200 bg-surface p-4 shadow-card transition-shadow hover:shadow-pop sm:p-5">
                  <div className="flex w-14 shrink-0 flex-col items-center justify-center rounded-md bg-emerald-50 py-2 text-emerald-800">
                    <span className="text-[11px] font-semibold uppercase">{formatInZone(e.startsAt, tz, { month: "short" })}</span>
                    <span className="text-2xl font-semibold leading-none tabular">{formatInZone(e.startsAt, tz, { day: "numeric" })}</span>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-[15px] font-semibold">{e.title}</h2>
                      <div className="flex shrink-0 gap-1">
                        {e.isPublic && (
                          <Badge tone="info">
                            <Globe className="size-3" /> Public
                          </Badge>
                        )}
                        {full && !past && <Badge tone="warning">Full</Badge>}
                        {!e.registrationOpen && !past && <Badge>Closed</Badge>}
                      </div>
                    </div>
                    <p className="mt-0.5 text-[13px] text-sand-600">{formatInZone(e.startsAt, tz, { weekday: "short", hour: "numeric", minute: "2-digit" })}</p>
                    {e.location && (
                      <p className="mt-0.5 flex items-center gap-1 truncate text-[13px] text-sand-500">
                        <MapPin className="size-3.5 shrink-0" /> {e.location}
                      </p>
                    )}
                    <div className="mt-auto pt-3">
                      <div className="mb-1.5 flex justify-between text-xs text-sand-500">
                        <span>{past ? `${e.attended} of ${plural(e.registered, "registrant")} attended` : plural(e.registered, "registration")}</span>
                        {e.capacity !== null && <span className="tabular">{`${e.places}/${e.capacity} places`}</span>}
                      </div>
                      {e.capacity !== null && <Progress value={(e.places / e.capacity) * 100} label={`${e.title} capacity`} />}
                    </div>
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
