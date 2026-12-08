"use client";
import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import { checkinFirstTimeAction, checkinPhoneAction } from "@/app/c/[slug]/actions";
import { Checkbox, Field, FormMessage, Input, SubmitButton, type ActionState } from "@/components/ui/form";
import { useT } from "@/i18n/client";
import type { T } from "@/i18n/t";

type Result =
  | { kind: "checked_in"; names: string[]; already: boolean; service: string }
  | { kind: "choose"; people: { id: string; firstName: string; already: boolean }[]; phone: string }
  | { kind: "unknown"; phone: string };

const listNames = (t: T, names: string[]) => (names.length <= 1 ? (names[0] ?? "") : t("common.list", { list: names.slice(0, -1).join(", "), last: names.at(-1)! }));

function Done({ r, slug, reset }: { r: Extract<Result, { kind: "checked_in" }>; slug: string; reset: () => void }) {
  const t = useT();
  const names = listNames(t, r.names);
  return (
    <div className="animate-rise py-4 text-center" role="status">
      <span className="mx-auto grid size-16 place-items-center rounded-full bg-emerald-50 text-emerald-600">
        <CheckCircle2 className="size-8" />
      </span>
      <h2 className="mt-6 font-serif text-[34px] leading-tight">{r.already ? t("public.checkin.alreadyIn") : t("public.checkin.welcome", { names })}</h2>
      <p className="mx-auto mt-3 max-w-sm text-[16px] text-sand-600">
        {r.already ? t.n("public.checkin.alreadyBody", r.names.length, { names, service: r.service }) : t("public.checkin.done", { service: r.service })}
      </p>
      <div className="mt-8 flex flex-col items-center gap-3">
        <button type="button" onClick={reset} className="text-[15px] font-medium text-emerald-700 hover:underline">
          {t("public.checkin.someoneElse")}
        </button>
        <Link href={`/c/${slug}/prayer`} className="text-[14px] text-sand-600 hover:underline">
          {t("public.sharePrayer")}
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
  const t = useT();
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
          <legend className="mb-3 text-[17px] font-medium">{t("public.checkin.whoHere")}</legend>
          <div className="flex flex-col gap-2">
            {r.people.map((p) => (
              <Checkbox key={p.id} name="personId" value={p.id} defaultChecked={!p.already} label={p.firstName} description={p.already ? t("public.checkin.alreadyChecked") : undefined} />
            ))}
          </div>
        </fieldset>
        <SubmitButton size="lg" pendingLabel={t("public.checkin.checking")}>
          {t("public.checkin.checkIn")}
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
          <p className="text-[17px] font-medium">{t("public.checkin.firstTime", { church })}</p>
          <p className="mt-1 text-[14px] text-sand-600">{t("public.checkin.unknownNumber")}</p>
        </div>
        <FormMessage state={newState} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("form.firstName")} error={newState?.fieldErrors?.firstName}>
            {(p) => <Input {...p} name="firstName" required autoComplete="given-name" className="h-12 text-[16px]" />}
          </Field>
          <Field label={t("form.lastName")} optional>
            {(p) => <Input {...p} name="lastName" autoComplete="family-name" className="h-12 text-[16px]" />}
          </Field>
        </div>
        <Field label={t("form.email")} optional error={newState?.fieldErrors?.email}>
          {(p) => <Input {...p} name="email" type="email" autoComplete="email" className="h-12 text-[16px]" />}
        </Field>
        <Checkbox name="whatsappOptIn" label={t("public.checkin.whatsapp")} />
        <SubmitButton size="lg" pendingLabel={t("public.checkin.checking")}>
          {t("public.checkin.checkMeIn")}
        </SubmitButton>
        <button type="button" onClick={reset} className="text-[14px] text-sand-600 hover:underline">
          {t("public.checkin.otherNumber")}
        </button>
      </form>
    );
  }

  return (
    <form action={phoneAction} className="flex flex-col gap-5">
      {hidden}
      <FormMessage state={phoneState} />
      <Field label={t("public.checkin.phone")} hint={t("public.checkin.phoneHint")} error={phoneState?.fieldErrors?.phone}>
        {(p) => <Input {...p} name="phone" type="tel" inputMode="tel" autoComplete="tel" required className="h-14 text-[20px] tracking-wide" />}
      </Field>
      <SubmitButton size="lg" pendingLabel={t("public.checkin.checking")}>
        {t("public.checkin.checkIn")}
      </SubmitButton>
    </form>
  );
}
