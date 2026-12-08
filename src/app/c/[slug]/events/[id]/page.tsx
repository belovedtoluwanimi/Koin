import { CalendarDays, ChevronLeft, MapPin, Ticket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicChurch as findPublicOrganization } from "@/app/c/[slug]/org";
import { EventRegistrationForm } from "@/components/public/event-registration";
import { formatInZone } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { systemCtx } from "@/server/authz/context";
import { getPublicEvent } from "@/server/services/events";

async function load(slug: string, id: string) {
  const org = await findPublicOrganization(slug);
  if (!org) return null;
  const event = await getPublicEvent(systemCtx(org.id), id);
  return event ? { org, event } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string; id: string }> }): Promise<Metadata> {
  const { slug, id } = await params;
  const r = await load(slug, id);
  return { title: r ? `${r.event.title} · ${r.org.name}` : "Not found", robots: { index: false } };
}

export default async function PublicEventPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await load(slug, id);
  if (!r) notFound();
  const { org, event: e } = r;
  const tz = org.timezone;
  const placesLeft = e.capacity === null ? null : Math.max(e.capacity - e.places, 0);
  const over = (e.endsAt ?? e.startsAt) < new Date();
  const price = e.priceMinor ? formatMoney(e.priceMinor, e.currency) : null;
  const joinWaitlist = placesLeft === 0 && e.waitlist;
  return (
    <div className="animate-rise">
      <Link href={`/c/${slug}/events`} className="mb-6 inline-flex items-center gap-1 text-[14px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> All events
      </Link>
      <h1 className="font-serif text-[40px] leading-[1.05] sm:text-[48px]">{e.title}</h1>
      <div className="mt-4 flex flex-col gap-2 text-[15px] text-sand-700">
        <p className="flex items-start gap-2">
          <CalendarDays className="mt-0.5 size-4 shrink-0 text-emerald-600" />
          <span>
            {formatInZone(e.startsAt, tz, { weekday: "long", day: "numeric", month: "long" })} · {formatInZone(e.startsAt, tz, { hour: "numeric", minute: "2-digit" })}
            {e.endsAt && `–${formatInZone(e.endsAt, tz, { hour: "numeric", minute: "2-digit" })}`}
          </span>
        </p>
        {e.location && (
          <p className="flex items-start gap-2">
            <MapPin className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            <span>{e.location}</span>
          </p>
        )}
        {price && (
          <p className="flex items-start gap-2" data-testid="ticket-price">
            <Ticket className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            <span>{price} a place</span>
          </p>
        )}
        {placesLeft !== null && placesLeft > 0 && placesLeft <= 20 && <p className="text-[14px] font-medium text-warning">Only {placesLeft} place{placesLeft === 1 ? "" : "s"} left</p>}
      </div>
      {e.description && <p className="mt-5 text-[16px] leading-relaxed whitespace-pre-line text-sand-600">{e.description}</p>}
      <div className="mt-8 border-t border-sand-200 pt-8">
        {over ? (
          <p className="text-[15px] text-sand-600">This event has already taken place. Thank you to everyone who came!</p>
        ) : !e.registrationOpen ? (
          <p className="text-[15px] text-sand-600">Registration for this event is closed.</p>
        ) : placesLeft === 0 && !joinWaitlist ? (
          <p className="text-[15px] text-sand-600">Sorry — this event is fully booked.</p>
        ) : (
          <>
            <h2 className="mb-2 text-[20px] font-semibold">{joinWaitlist ? "This event is full" : price ? "Get your ticket" : "Save your place"}</h2>
            <p className="mb-5 text-[15px] text-sand-600">
              {joinWaitlist
                ? "Join the waiting list and we'll message you if a place opens up."
                : price
                  ? `${price} a place, paid securely with Paystack. Your place is held while you pay.`
                  : "It only takes a moment."}
            </p>
            <EventRegistrationForm slug={slug} eventId={e.id} title={e.title} placesLeft={placesLeft} price={price} waitlist={joinWaitlist} />
          </>
        )}
      </div>
    </div>
  );
}
