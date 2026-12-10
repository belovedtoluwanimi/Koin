"use client";
import { useActionState } from "react";
import { submitEventRegistration } from "@/app/c/[slug]/actions";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton } from "@/components/ui/form";
import { useT } from "@/i18n/client";
import { Hidden, ThankYou } from "./forms";

/** ticketUrl only when this form created the person; otherwise `sent` says whether it went to their own phone or email. */
type Registered = { name: string; already: boolean; status: string; ticketUrl?: string; sent?: boolean };

export function EventRegistrationForm({
  slug,
  eventId,
  title,
  placesLeft,
  waitlist,
}: {
  slug: string;
  eventId: string;
  title: string;
  placesLeft: number | null;
  /** The event is full and people are joining the waiting list. */
  waitlist?: boolean;
}) {
  const t = useT();
  const [state, action] = useActionState(submitEventRegistration, undefined);
  const d = state?.ok ? (state.data as Registered) : null;
  if (d) {
    const ticket = d.ticketUrl ? { href: d.ticketUrl.replace(`/c/${slug}`, ""), label: t("public.reg.seeTicket") } : { href: "/events", label: t("public.reg.seeOther") };
    const name = { name: d.name };
    const sent = d.ticketUrl || d.sent === undefined ? null : d.sent ? t("public.reg.ticketSent") : t("public.reg.ticketNotSent");
    const [heading, body] =
      d.status === "waitlisted"
        ? [d.already ? t("public.reg.alreadyWaitlist", name) : t("public.reg.onWaitlist", name), [t("public.reg.waitlistBody", { title }), sent].filter(Boolean).join(" ")]
        : sent
          ? [d.already ? t("public.reg.alreadyRegistered", name) : t("public.reg.registered", name), `${t("public.reg.alreadyBody", { title })} ${sent}`]
          : d.already
            ? [t("public.reg.alreadyRegistered", name), t("public.reg.alreadyBody", { title })]
            : [t("public.reg.registered", name), t("public.reg.registeredBody", { title })];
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
        <Field label={t("form.firstName")} error={fe?.firstName}>
          {(p) => <Input {...p} name="firstName" autoComplete="given-name" required className="h-12 text-base" />}
        </Field>
        <Field label={t("form.lastName")} optional error={fe?.lastName}>
          {(p) => <Input {...p} name="lastName" autoComplete="family-name" className="h-12 text-base" />}
        </Field>
      </div>
      <Field label={t("form.phoneWhatsapp")} error={fe?.phone} hint={t("public.reg.phoneHint")}>
        {(p) => <Input {...p} name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0803 123 4567" className="h-12 text-base" />}
      </Field>
      <Field label={t("form.email")} optional error={fe?.email}>
        {(p) => <Input {...p} name="email" type="email" autoComplete="email" className="h-12 text-base" />}
      </Field>
      {maxGuests > 0 && (
        <Field label={t("public.reg.bringing")} error={fe?.guests}>
          {(p) => (
            <Select {...p} name="guests" defaultValue="0" className="h-12 text-base">
              <option value="0">{t("event.justMe")}</option>
              {Array.from({ length: maxGuests }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {t.n("public.reg.guests", n)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <Checkbox name="whatsappOptIn" defaultChecked label={t("form.whatsappOk")} />
      <SubmitButton size="lg" className="h-13 text-base" pendingLabel={waitlist ? t("public.reg.joining") : t("public.reg.registering")}>
        {waitlist ? t("event.joinWaitlist") : t("event.register")}
      </SubmitButton>
    </form>
  );
}

