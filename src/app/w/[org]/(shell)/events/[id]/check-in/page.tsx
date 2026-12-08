import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/app/access-denied";
import { CheckInStation } from "@/components/events/check-in-station";
import { PageHeader } from "@/components/ui/primitives";
import { formatInZone } from "@/lib/dates";
import { requireOrgPage } from "@/server/authz/context";
import { NotFoundError } from "@/server/errors";
import { getEvent } from "@/server/services/events";

export const metadata = { title: "Check-in" };

export default async function EventCheckInPage({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org, id } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("events.manage")) return <AccessDenied what="event check-in" />;
  let data;
  try {
    data = await getEvent(ctx, id);
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
  const { event: e, registrations } = data;
  const people = registrations
    .filter((r) => r.status !== "cancelled")
    .map((r) => ({ id: r.id, name: `${r.firstName} ${r.lastName}`.trim(), guests: r.guests, status: r.status, ticketCode: r.ticketCode }));
  return (
    <div className="mx-auto max-w-xl animate-rise">
      <Link href={`/w/${org}/events/${e.id}`} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> {e.title}
      </Link>
      <PageHeader title="Check-in" description={`${e.title} · ${formatInZone(e.startsAt, ctx.org.timezone, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}`} />
      <CheckInStation slug={org} eventId={e.id} people={people} />
    </div>
  );
}
