import { CalendarDays, CircleCheck, CircleX, Clock, ListOrdered, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { getPublicChurch as findPublicOrganization } from "@/app/c/[slug]/org";
import { dateLocale } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { formatInZone } from "@/lib/dates";
import { appUrl } from "@/server/email";
import { publicTicket } from "@/server/services/event-tickets";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const org = await findPublicOrganization((await params).slug);
  return { title: (await getT(org?.language))("public.ticket.metaTitle"), robots: { index: false } };
}

/** A ticket: its QR code to show at the door, or where they are on the waiting list. */
export default async function TicketPage({ params }: { params: Promise<{ slug: string; code: string }> }) {
  const { slug, code } = await params;
  const org = await findPublicOrganization(slug);
  if (!org) notFound();
  const [tk, t] = await Promise.all([publicTicket(org.id, code), getT(org.language)]);
  if (!tk) notFound();
  const tz = org.timezone;
  const dl = dateLocale(t.locale);
  const e = tk.event;
  const when = `${formatInZone(e.startsAt, tz, { weekday: "long", day: "numeric", month: "long" }, dl)} · ${formatInZone(e.startsAt, tz, { hour: "numeric", minute: "2-digit" }, dl)}`;
  const places = 1 + tk.guests;
  const confirmed = tk.status === "registered" || tk.status === "attended";
  const qr = confirmed
    ? await QRCode.toString(appUrl(`/c/${slug}/ticket/${tk.code}`), { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0f1412", light: "#ffffff" } })
    : null;

  return (
    <div className="animate-rise" data-testid="ticket" data-status={tk.status}>
      <p className="text-[14px] font-medium tracking-wide text-emerald-700 uppercase">{org.name}</p>
      <h1 className="mt-2 font-serif text-[36px] leading-[1.05] sm:text-[44px]">{e.title}</h1>
      <div className="mt-4 flex flex-col gap-2 text-[15px] text-sand-700">
        <p className="flex items-start gap-2">
          <CalendarDays className="mt-0.5 size-4 shrink-0 text-emerald-600" />
          {when}
        </p>
        {e.location && (
          <p className="flex items-start gap-2">
            <MapPin className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            {e.location}
          </p>
        )}
      </div>

      <div className="mt-8 rounded-2xl border border-sand-200 bg-white p-6 text-center shadow-sm">
        {confirmed ? (
          <>
            <p className="flex items-center justify-center gap-2 text-[15px] font-medium text-emerald-700">
              <CircleCheck className="size-5" /> {tk.status === "attended" ? t("public.ticket.checkedIn") : t("public.ticket.youreIn")}
            </p>
            <div className="mx-auto mt-4 w-56 max-w-full [&_svg]:h-auto [&_svg]:w-full" role="img" aria-label={t("public.ticket.qr")} dangerouslySetInnerHTML={{ __html: qr! }} />
            <p className="mt-3 font-mono text-[22px] font-semibold tracking-[0.2em]" data-testid="ticket-code">
              {tk.code}
            </p>
            <p className="mt-2 text-[14px] text-sand-600">
              {tk.guests ? t.n("public.ticket.withGuests", tk.guests, { name: tk.firstName }) : tk.firstName} · {t.n("public.ticket.places", places)}
            </p>
            <p className="mt-4 text-[13px] text-sand-500">{t("public.ticket.showAtDoor")}</p>
          </>
        ) : tk.status === "waitlisted" ? (
          <>
            <ListOrdered className="mx-auto size-10 text-sand-500" />
            <p className="mt-3 text-[18px] font-semibold">{t("public.ticket.waitlistTitle")}</p>
            <p className="mt-2 text-[15px] text-sand-600" data-testid="waitlist-position">
              {tk.waitlistPosition === 1 ? t("public.ticket.next") : t("public.ticket.position", { count: tk.waitlistPosition ?? "" })} {t("public.ticket.willMessage")}
            </p>
          </>
        ) : tk.status === "expired" ? (
          <>
            <Clock className="mx-auto size-10 text-sand-400" />
            <p className="mt-3 text-[18px] font-semibold">{t("public.ticket.expired")}</p>
            <Link href={`/c/${slug}/events/${e.id}`} className="mt-4 inline-block text-[15px] font-medium text-emerald-700 hover:underline">
              {t("public.ticket.registerAgain")}
            </Link>
          </>
        ) : (
          <>
            <CircleX className="mx-auto size-10 text-sand-400" />
            <p className="mt-3 text-[18px] font-semibold">{t("public.ticket.cancelled")}</p>
            <Link href={`/c/${slug}/events/${e.id}`} className="mt-4 inline-block text-[15px] font-medium text-emerald-700 hover:underline">
              {t("public.ticket.registerAgain")}
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
