import { CalendarDays, ChevronLeft, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicChurch as findPublicOrganization } from "@/app/c/[slug]/org";
import { dateLocale } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { EventRegistrationForm } from "@/components/public/event-registration";
import { formatInZone } from "@/lib/dates";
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
  return { title: r ? `${r.event.title} · ${r.org.name}` : (await getT())("common.notFound"), robots: { index: false } };
}

export default async function PublicEventPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await load(slug, id);
  if (!r) notFound();
  const { org, event: e } = r;
  const tz = org.timezone;
  const t = await getT(org.language);
  const dl = dateLocale(t.locale);
  const placesLeft = e.capacity === null ? null : Math.max(e.capacity - e.places, 0);
  const over = (e.endsAt ?? e.startsAt) < new Date();
  const joinWaitlist = placesLeft === 0 && e.waitlist;
  return (
    <div className="animate-rise">
      <Link href={`/c/${slug}/events`} className="mb-6 inline-flex items-center gap-1 text-[14px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> {t("common.allEvents")}
      </Link>
      <h1 className="font-serif text-[40px] leading-[1.05] sm:text-[48px]">{e.title}</h1>
      <div className="mt-4 flex flex-col gap-2 text-[15px] text-sand-700">
        <p className="flex items-start gap-2">
          <CalendarDays className="mt-0.5 size-4 shrink-0 text-emerald-600" />
          <span>
            {formatInZone(e.startsAt, tz, { weekday: "long", day: "numeric", month: "long" }, dl)} · {formatInZone(e.startsAt, tz, { hour: "numeric", minute: "2-digit" }, dl)}
            {e.endsAt && `–${formatInZone(e.endsAt, tz, { hour: "numeric", minute: "2-digit" }, dl)}`}
          </span>
        </p>
        {e.location && (
          <p className="flex items-start gap-2">
            <MapPin className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            <span>{e.location}</span>
          </p>
        )}
        {placesLeft !== null && placesLeft > 0 && placesLeft <= 20 && <p className="text-[14px] font-medium text-warning">{t.n("public.event.placesLeft", placesLeft)}</p>}
      </div>
      {e.description && <p className="mt-5 text-[16px] leading-relaxed whitespace-pre-line text-sand-600">{e.description}</p>}
      <div className="mt-8 border-t border-sand-200 pt-8">
        {over ? (
          <p className="text-[15px] text-sand-600">{t("public.event.over")}</p>
        ) : !e.registrationOpen ? (
          <p className="text-[15px] text-sand-600">{t("public.event.closed")}</p>
        ) : placesLeft === 0 && !joinWaitlist ? (
          <p className="text-[15px] text-sand-600">{t("public.event.full")}</p>
        ) : (
          <>
            <h2 className="mb-2 text-[20px] font-semibold">{joinWaitlist ? t("public.event.fullTitle") : t("public.event.saveTitle")}</h2>
            <p className="mb-5 text-[15px] text-sand-600">
              {joinWaitlist ? t("public.event.waitlistIntro") : t("public.event.saveIntro")}
            </p>
            <EventRegistrationForm slug={slug} eventId={e.id} title={e.title} placesLeft={placesLeft} waitlist={joinWaitlist} />
          </>
        )}
      </div>
    </div>
  );
}
