import { ArrowRight, CalendarDays, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicChurch as findPublicOrganization } from "@/app/c/[slug]/org";
import { formatInZone } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { systemCtx } from "@/server/authz/context";
import { listPublicEvents } from "@/server/services/events";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const org = await findPublicOrganization((await params).slug);
  return { title: org ? `Events at ${org.name}` : "Not found", robots: { index: false } };
}

export default async function PublicEventsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const org = await findPublicOrganization(slug);
  if (!org) notFound();
  const list = await listPublicEvents(systemCtx(org.id));
  return (
    <div className="animate-rise">
      <h1 className="font-serif text-[40px] leading-[1.05] sm:text-[48px]">
        Coming up at <em className="text-emerald-700">{org.name}.</em>
      </h1>
      <p className="mt-3 mb-8 text-[16px] text-sand-600">Everyone is welcome. Register in under a minute.</p>
      {list.length === 0 ? (
        <div className="rounded-xl border border-sand-200 bg-surface p-8 text-center shadow-card">
          <CalendarDays className="mx-auto size-6 text-emerald-600" />
          <p className="mt-3 text-[15px] font-medium">No upcoming events right now</p>
          <p className="mt-1 text-sm text-sand-500">Check back soon — or join us this Sunday.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((e) => {
            const full = e.capacity !== null && e.places >= e.capacity;
            return (
              <li key={e.id}>
                <Link href={`/c/${slug}/events/${e.id}`} className="group flex items-center gap-4 rounded-xl border border-sand-200 bg-surface p-5 shadow-card transition-all hover:border-sand-300 hover:shadow-pop">
                  <span className="flex w-14 shrink-0 flex-col items-center rounded-lg bg-emerald-50 py-2 text-emerald-800">
                    <span className="text-[11px] font-semibold uppercase">{formatInZone(e.startsAt, org.timezone, { month: "short" })}</span>
                    <span className="text-2xl font-semibold leading-none">{formatInZone(e.startsAt, org.timezone, { day: "numeric" })}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] font-semibold">{e.title}</span>
                    <span className="block text-[14px] text-sand-600">{formatInZone(e.startsAt, org.timezone, { weekday: "long", hour: "numeric", minute: "2-digit" })}</span>
                    {e.location && (
                      <span className="mt-0.5 flex items-center gap-1 truncate text-[13px] text-sand-500">
                        <MapPin className="size-3.5 shrink-0" /> {e.location}
                      </span>
                    )}
                    {(full || !e.registrationOpen) && <span className="mt-1 block text-[13px] font-medium text-warning">{full ? (e.waitlist ? "Full · waiting list open" : "Fully booked") : "Registration closed"}</span>}
                    {e.priceMinor ? <span className="mt-1 block text-[13px] text-sand-500">{formatMoney(e.priceMinor, e.currency)} a place</span> : null}
                  </span>
                  <ArrowRight className="size-5 shrink-0 text-sand-400 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
