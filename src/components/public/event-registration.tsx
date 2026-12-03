"use client";
import { useActionState } from "react";
import { submitEventRegistration } from "@/app/c/[slug]/actions";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton } from "@/components/ui/form";
import { Hidden, ThankYou } from "./forms";

export function EventRegistrationForm({ slug, eventId, title, placesLeft }: { slug: string; eventId: string; title: string; placesLeft: number | null }) {
  const [state, action] = useActionState(submitEventRegistration, undefined);
  if (state?.ok) {
    const d = state.data as { name: string; already: boolean };
    return (
      <ThankYou
        slug={slug}
        title={d.already ? `You're already registered, ${d.name}.` : `You're registered, ${d.name}!`}
        body={d.already ? `We have your place for ${title}. See you there!` : `We've saved your place for ${title}. We can't wait to see you.`}
        other={{ href: "/events", label: "See other events" }}
      />
    );
  }
  const fe = state?.fieldErrors;
  const maxGuests = placesLeft === null ? 10 : Math.max(0, Math.min(10, placesLeft - 1));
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
      <Field label="Email" optional error={fe?.email}>
        {(p) => <Input {...p} name="email" type="email" autoComplete="email" className="h-12 text-base" />}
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
      <SubmitButton size="lg" className="h-13 text-base" pendingLabel="Registering…">
        Register
      </SubmitButton>
    </form>
  );
}
