import { CalendarDays, CircleCheck, CircleX, Clock, ListOrdered, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { getPublicChurch as findPublicOrganization } from "@/app/c/[slug]/org";
import { PayTicketButton } from "@/components/public/event-registration";
import { formatInZone } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { appUrl } from "@/server/email";
import { checkTicketPayment, publicTicket } from "@/server/services/event-tickets";

export const metadata: Metadata = { title: "Your ticket", robots: { index: false } };

/**
 * A ticket: its QR code to show at the door, or what's still needed (paying, or waiting for a place).
 * Paystack sends people back here after paying (?reference=…); the payment is checked with Paystack first.
 */
export default async function TicketPage({ params, searchParams }: { params: Promise<{ slug: string; code: string }>; searchParams: Promise<{ reference?: string; trxref?: string }> }) {
  const { slug, code } = await params;
  const sp = await searchParams;
  const org = await findPublicOrganization(slug);
  if (!org) notFound();
  const payment = sp.reference || sp.trxref ? await checkTicketPayment(org.id, code) : null;
  const t = await publicTicket(org.id, code);
  if (!t) notFound();
  const tz = org.timezone;
  const e = t.event;
  const when = `${formatInZone(e.startsAt, tz, { weekday: "long", day: "numeric", month: "long" })} · ${formatInZone(e.startsAt, tz, { hour: "numeric", minute: "2-digit" })}`;
  const places = 1 + t.guests;
  const confirmed = t.status === "registered" || t.status === "attended";
  const qr = confirmed
    ? await QRCode.toString(appUrl(`/c/${slug}/ticket/${t.code}`), { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0f1412", light: "#ffffff" } })
    : null;
  const amount = t.amountMinor ? formatMoney(t.amountMinor, t.currency) : null;

  return (
    <div className="animate-rise" data-testid="ticket" data-status={t.status}>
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
              <CircleCheck className="size-5" /> {t.status === "attended" ? "Checked in" : "You're in"}
            </p>
            <div className="mx-auto mt-4 w-56 max-w-full [&_svg]:h-auto [&_svg]:w-full" role="img" aria-label="Ticket QR code" dangerouslySetInnerHTML={{ __html: qr! }} />
            <p className="mt-3 font-mono text-[22px] font-semibold tracking-[0.2em]" data-testid="ticket-code">
              {t.code}
            </p>
            <p className="mt-2 text-[14px] text-sand-600">
              {t.firstName}
              {t.guests ? ` + ${t.guests} ${t.guests === 1 ? "guest" : "guests"}` : ""} · {places} {places === 1 ? "place" : "places"}
              {t.amountPaidMinor ? ` · paid ${formatMoney(t.amountPaidMinor, t.currency)}` : ""}
            </p>
            <p className="mt-4 text-[13px] text-sand-500">Show this at the door. A screenshot works too.</p>
          </>
        ) : t.status === "waitlisted" ? (
          <>
            <ListOrdered className="mx-auto size-10 text-sand-500" />
            <p className="mt-3 text-[18px] font-semibold">You&apos;re on the waiting list</p>
            <p className="mt-2 text-[15px] text-sand-600" data-testid="waitlist-position">
              {t.waitlistPosition === 1 ? "You're next in line." : `You're number ${t.waitlistPosition} in line.`} If a place opens up, we&apos;ll message you
              {amount ? " with a link to pay" : ""}.
            </p>
          </>
        ) : t.status === "pending_payment" || t.status === "expired" ? (
          <>
            {payment?.status === "pending" ? (
              <>
                <Clock className="mx-auto size-10 text-sand-500" />
                <p className="mt-3 text-[18px] font-semibold">We&apos;re still confirming your payment</p>
                <p className="mt-2 text-[15px] text-sand-600">
                  {payment.reason ?? "Paystack hasn't confirmed it yet."} If you were charged, your ticket will appear here once Paystack confirms it. Please don&apos;t pay again.
                </p>
              </>
            ) : (
              <>
                {payment?.status === "failed" && (
                  <p className="mb-4 flex items-center justify-center gap-2 text-[14px] text-danger">
                    <CircleX className="size-4" /> The payment didn&apos;t go through{payment.reason ? `: ${payment.reason}` : ""}. No money was taken.
                  </p>
                )}
                <p className="text-[18px] font-semibold">
                  {amount} for {places} {places === 1 ? "place" : "places"}
                </p>
                <p className="mt-2 mb-5 text-[15px] text-sand-600">
                  {t.status === "expired"
                    ? "The time to pay ran out, but you can still pay if there are places left."
                    : `Your ${places === 1 ? "place is" : "places are"} held until ${formatInZone(t.holdUntil!, tz, { weekday: "short", hour: "numeric", minute: "2-digit" })}.`}
                </p>
                {t.canPay ? (
                  <PayTicketButton slug={slug} code={t.code} amount={amount!} />
                ) : (
                  <p className="text-[14px] text-sand-500">Paying online isn&apos;t available just now. Please contact the church.</p>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <CircleX className="mx-auto size-10 text-sand-400" />
            <p className="mt-3 text-[18px] font-semibold">This registration was cancelled</p>
            <Link href={`/c/${slug}/events/${e.id}`} className="mt-4 inline-block text-[15px] font-medium text-emerald-700 hover:underline">
              Register again
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
