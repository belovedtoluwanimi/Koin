"use client";
import { useActionState, useEffect } from "react";
import { payTicketAction, submitEventRegistration } from "@/app/c/[slug]/actions";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton } from "@/components/ui/form";
import { Hidden, ThankYou } from "./forms";

type Registered = { name: string; already: boolean; status: string; ticketUrl?: string; payUrl?: string | null };

export function EventRegistrationForm({
  slug,
  eventId,
  title,
  placesLeft,
  price,
  waitlist,
}: {
  slug: string;
  eventId: string;
  title: string;
  placesLeft: number | null;
  /** Formatted ticket price, when the event is paid. */
  price?: string | null;
  /** The event is full and people are joining the waiting list. */
  waitlist?: boolean;
}) {
  const [state, action] = useActionState(submitEventRegistration, undefined);
  const d = state?.ok ? (state.data as Registered) : null;
  const payUrl = d?.status === "pending_payment" && !d.already ? d.payUrl : null;
  useEffect(() => {
    if (payUrl) window.location.assign(payUrl);
  }, [payUrl]);
  if (d) {
    if (payUrl) return <p className="text-[15px] text-sand-600">Taking you to Paystack to pay for your ticket…</p>;
    const ticket = d.ticketUrl ? { href: d.ticketUrl.replace(`/c/${slug}`, ""), label: d.status === "pending_payment" ? "Pay for your ticket" : "See your ticket" } : { href: "/events", label: "See other events" };
    const [heading, body] =
      d.status === "waitlisted"
        ? [d.already ? `You're already on the waiting list, ${d.name}.` : `You're on the waiting list, ${d.name}.`, `${title} is full just now. If a place opens up we'll message you straight away.`]
        : d.status === "pending_payment"
          ? [`Almost there, ${d.name}.`, `Your place at ${title} is held for a short while. Pay for your ticket to confirm it.`]
          : d.already
            ? [`You're already registered, ${d.name}.`, `We have your place for ${title}. See you there!`]
            : [`You're registered, ${d.name}!`, `We've saved your place for ${title}. Show your ticket at the door.`];
    return <ThankYou slug={slug} title={heading} body={body} other={ticket} />;
  }
  const fe = state?.fieldErrors;
  const maxGuests = placesLeft === null || waitlist ? 10 : Math.max(0, Math.min(10, placesLeft - 1));
  return (
    <form action={action} className="relative flex flex-col gap-5" noValidate>
      <Hidden slug={slug} />
      <input type="hidden" name="eventId" value={eventId} />
      <FormMessage state={state} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="First name" error={fe?.firstName}>
          {(p) => <Input {...p} name="firstName" autoComplete="given-name" required className="h-12 text-base" />}
        </Field>
        <Field label="Last name" optional error={fe?.lastName}>
          {(p) => <Input {...p} name="lastName" autoComplete="family-name" className="h-12 text-base" />}
        </Field>
      </div>
      <Field label="Phone (WhatsApp)" error={fe?.phone} hint="We'll use this to confirm your place.">
        {(p) => <Input {...p} name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0803 123 4567" className="h-12 text-base" />}
      </Field>
      <Field label="Email" optional={!price} hint={price ? "Your ticket and receipt are sent here." : undefined} error={fe?.email}>
        {(p) => <Input {...p} name="email" type="email" autoComplete="email" required={!!price} className="h-12 text-base" />}
      </Field>
      {maxGuests > 0 && (
        <Field label="Bringing anyone?" error={fe?.guests}>
          {(p) => (
            <Select {...p} name="guests" defaultValue="0" className="h-12 text-base">
              <option value="0">Just me</option>
              {Array.from({ length: maxGuests }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  Me + {n} guest{n === 1 ? "" : "s"}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <Checkbox name="whatsappOptIn" defaultChecked label="It's okay to message me on WhatsApp" />
      <SubmitButton size="lg" className="h-13 text-base" pendingLabel={waitlist ? "Joining…" : "Registering…"}>
        {waitlist ? "Join the waiting list" : price ? "Continue to payment" : "Register"}
      </SubmitButton>
    </form>
  );
}

/** The ticket page's Pay button: starts a Paystack payment and goes there. */
export function PayTicketButton({ slug, code, amount }: { slug: string; code: string; amount: string }) {
  const [state, action] = useActionState(payTicketAction, undefined);
  const url = state?.ok ? (state.data as { url?: string } | undefined)?.url : undefined;
  useEffect(() => {
    if (url) window.location.assign(url);
  }, [url]);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="code" value={code} />
      <FormMessage state={state} />
      <SubmitButton size="lg" className="h-12 text-base" disabled={!!url} pendingLabel="One moment…">
        {url ? "Taking you to Paystack…" : `Pay ${amount}`}
      </SubmitButton>
    </form>
  );
}
