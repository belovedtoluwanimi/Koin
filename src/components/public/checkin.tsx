"use client";
import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import { checkinFirstTimeAction, checkinPhoneAction } from "@/app/c/[slug]/actions";
import { Checkbox, Field, FormMessage, Input, SubmitButton, type ActionState } from "@/components/ui/form";

type Result =
  | { kind: "checked_in"; names: string[]; already: boolean; service: string }
  | { kind: "choose"; people: { id: string; firstName: string; already: boolean }[]; phone: string }
  | { kind: "unknown"; phone: string };

const listNames = (names: string[]) => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

function Done({ r, slug, reset }: { r: Extract<Result, { kind: "checked_in" }>; slug: string; reset: () => void }) {
  return (
    <div className="animate-rise py-4 text-center" role="status">
      <span className="mx-auto grid size-16 place-items-center rounded-full bg-emerald-50 text-emerald-600">
        <CheckCircle2 className="size-8" />
      </span>
      <h2 className="mt-6 font-serif text-[34px] leading-tight">{r.already ? "You're already in" : `Welcome, ${listNames(r.names)}!`}</h2>
      <p className="mx-auto mt-3 max-w-sm text-[16px] text-sand-600">
        {r.already ? `${listNames(r.names)} ${r.names.length > 1 ? "are" : "is"} checked in for ${r.service}.` : `You're checked in for ${r.service}. Enjoy the service.`}
      </p>
      <div className="mt-8 flex flex-col items-center gap-3">
        <button type="button" onClick={reset} className="text-[15px] font-medium text-emerald-700 hover:underline">
          Check in someone else
        </button>
        <Link href={`/c/${slug}/prayer`} className="text-[14px] text-sand-600 hover:underline">
          Share a prayer request
        </Link>
      </div>
    </div>
  );
}

/** Self check-in: phone number first; a shared number asks who's here; a new number gets a short welcome form. */
export function CheckinForm({ slug, token, church }: { slug: string; token: string; church: string }) {
  const [round, setRound] = useState(0);
  return <Steps key={round} slug={slug} token={token} church={church} reset={() => setRound((n) => n + 1)} />;
}

function Steps({ slug, token, church, reset }: { slug: string; token: string; church: string; reset: () => void }) {
  // On an error, keep the step we were on (e.g. the "who's here" list) instead of starting over.
  const [phoneState, phoneAction] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const r = await checkinPhoneAction(prev, fd);
    return r?.error ? { ...r, data: prev?.data } : r;
  }, undefined);
  const [newState, newAction] = useActionState<ActionState, FormData>(checkinFirstTimeAction, undefined);
  const r = ((newState?.data ?? phoneState?.data) as Result | undefined) ?? null;
  const hidden = (
    <>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="token" value={token} />
    </>
  );

  if (r?.kind === "checked_in") return <Done r={r} slug={slug} reset={reset} />;

  if (r?.kind === "choose") {
    return (
      <form action={phoneAction} className="flex flex-col gap-5">
        {hidden}
        <input type="hidden" name="phone" value={r.phone} />
        <input type="hidden" name="step" value="choose" />
        <FormMessage state={phoneState?.error ? phoneState : undefined} />
        <fieldset>
          <legend className="mb-3 text-[17px] font-medium">Who&apos;s here today?</legend>
          <div className="flex flex-col gap-2">
            {r.people.map((p) => (
              <Checkbox key={p.id} name="personId" value={p.id} defaultChecked={!p.already} label={p.firstName} description={p.already ? "Already checked in" : undefined} />
            ))}
          </div>
        </fieldset>
        <SubmitButton size="lg" pendingLabel="Checking in…">
          Check in
        </SubmitButton>
      </form>
    );
  }

  if (r?.kind === "unknown") {
    return (
      <form action={newAction} className="flex flex-col gap-5">
        {hidden}
        <input type="hidden" name="phone" value={r.phone} />
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-[17px] font-medium">First time at {church}?</p>
          <p className="mt-1 text-[14px] text-sand-600">We don&apos;t have that number yet. Tell us your name and you&apos;re in.</p>
        </div>
        <FormMessage state={newState} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First name" error={newState?.fieldErrors?.firstName}>
            {(p) => <Input {...p} name="firstName" required autoComplete="given-name" className="h-12 text-[16px]" />}
          </Field>
          <Field label="Last name" optional>
            {(p) => <Input {...p} name="lastName" autoComplete="family-name" className="h-12 text-[16px]" />}
          </Field>
        </div>
        <Field label="Email" optional error={newState?.fieldErrors?.email}>
          {(p) => <Input {...p} name="email" type="email" autoComplete="email" className="h-12 text-[16px]" />}
        </Field>
        <Checkbox name="whatsappOptIn" label="Happy to hear from us on WhatsApp" />
        <SubmitButton size="lg" pendingLabel="Checking in…">
          Check me in
        </SubmitButton>
        <button type="button" onClick={reset} className="text-[14px] text-sand-600 hover:underline">
          Try a different number
        </button>
      </form>
    );
  }

  return (
    <form action={phoneAction} className="flex flex-col gap-5">
      {hidden}
      <FormMessage state={phoneState} />
      <Field label="Your phone number" hint="The one the church has for you. Local numbers like 0803 123 4567 are fine." error={phoneState?.fieldErrors?.phone}>
        {(p) => <Input {...p} name="phone" type="tel" inputMode="tel" autoComplete="tel" required className="h-14 text-[20px] tracking-wide" />}
      </Field>
      <SubmitButton size="lg" pendingLabel="Checking in…">
        Check in
      </SubmitButton>
    </form>
  );
}
