"use client";
import { LogOut } from "lucide-react";
import { useActionState, useState } from "react";
import { cancelEventAction, prayerAction, profileChangeAction, registerEventAction, signOutAction } from "@/app/m/[slug]/actions";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton, Textarea, type ActionState } from "@/components/ui/form";
import { useT } from "@/i18n/client";
import { clearMemberCache } from "./service-worker";

export function EventRegister({
  slug,
  eventId,
  registered,
  status,
  ticketCode,
  guests,
  full,
  waitlist,
  open,
}: {
  slug: string;
  eventId: string;
  registered: boolean;
  status: string | null;
  ticketCode: string | null;
  guests: number;
  full: boolean;
  waitlist: boolean;
  open: boolean;
}) {
  const t = useT();
  const [state, action] = useActionState(registered ? cancelEventAction : registerEventAction, undefined);
  const ticket = ticketCode ? `/c/${slug}/ticket/${ticketCode}` : null;
  if (registered) {
    const label = status === "waitlisted" ? t("member.events.onWaitlist") : guests ? t("member.events.registeredGuests", { count: guests }) : t("member.events.registered");
    return (
      <form action={action} className="mt-3 flex flex-wrap items-center gap-3">
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="eventId" value={eventId} />
        <span className={status === "registered" || status === "attended" ? "text-[14px] font-medium text-emerald-700" : "text-[14px] font-medium text-warning"}>{label}</span>
        {ticket && status !== "waitlisted" && (
          <a href={ticket} className="text-[14px] font-medium text-emerald-700 underline">
            {t("member.events.ticket")}
          </a>
        )}
        <SubmitButton variant="ghost" size="sm">
          {t("common.cancel")}
        </SubmitButton>
        {state?.error && <p className="w-full text-[13px] text-danger">{state.error}</p>}
      </form>
    );
  }
  if (!open) return <p className="mt-3 text-[14px] text-sand-500">{t("member.events.closed")}</p>;
  if (full && !waitlist) return <p className="mt-3 text-[14px] text-sand-500">{t("member.events.full")}</p>;
  return (
    <form action={action} className="mt-3 flex flex-wrap items-end gap-3">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="eventId" value={eventId} />
      <Field label={t("member.events.guests")} className="w-36">
        {(p) => (
          <Select {...p} name="guests" defaultValue="0" className="h-10">
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n === 0 ? t("event.justMe") : `+${n}`}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <SubmitButton>{full ? t("event.joinWaitlist") : t("event.register")}</SubmitButton>
      {state?.error && <p className="w-full text-[13px] text-danger">{state.error}</p>}
      {state?.message && !state.error && <p className="w-full text-[13px] text-sand-600">{state.message}</p>}
    </form>
  );
}

export function PrayerForm({ slug }: { slug: string }) {
  const t = useT();
  const [key, setKey] = useState(0);
  const [state, action] = useActionState(async (s: ActionState, fd: FormData) => {
    const r = await prayerAction(s, fd);
    if (r?.ok) setKey((k) => k + 1);
    return r;
  }, undefined);
  return (
    <div className="flex flex-col gap-4">
      <FormMessage state={state} />
      <form key={key} action={action} className="flex flex-col gap-4">
        <input type="hidden" name="slug" value={slug} />
        <Field label={t("member.prayer.how")} error={state?.fieldErrors?.body}>
          {(p) => <Textarea {...p} name="body" rows={4} required maxLength={4000} className="text-base" />}
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-[13px] font-medium text-sand-700">{t("prayer.whoMaySee")}</legend>
          {[
            ["private", t("prayer.pastorsOnly")],
            ["team", t("prayer.ourTeam")],
          ].map(([v, l]) => (
            <label key={v} className="flex items-center gap-2 text-[15px]">
              <input type="radio" name="privacy" value={v} defaultChecked={v === "private"} className="size-4 accent-emerald-600" /> {l}
            </label>
          ))}
        </fieldset>
        <Checkbox name="urgent" label={t("prayer.urgent")} />
        <div>
          <SubmitButton size="lg">{t("prayer.send")}</SubmitButton>
        </div>
      </form>
    </div>
  );
}

type Profile = { preferredName: string | null; phone: string | null; email: string | null; address: string | null; city: string | null };

export function ProfileChangeForm({ slug, person, householdAddress }: { slug: string; person: Profile; householdAddress: string | null | undefined }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(async (s: ActionState, fd: FormData) => {
    const r = await profileChangeAction(s, fd);
    if (r?.ok) setOpen(false);
    return r;
  }, undefined);
  const fe = state?.fieldErrors;
  if (!open) {
    return (
      <div className="flex flex-col gap-3">
        {state?.ok && <FormMessage state={state} />}
        <div>
          <Button variant="secondary" onClick={() => setOpen(true)}>
            {t("member.me.update")}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="slug" value={slug} />
      <FormMessage state={state} />
      <p className="text-[14px] text-sand-600">{t("member.me.updateIntro")}</p>
      <Field label={t("member.me.preferredName")} optional>
        {(p) => <Input {...p} name="preferredName" defaultValue={person.preferredName ?? ""} className="h-11 text-base" />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("form.phone")} error={fe?.phone}>
          {(p) => <Input {...p} name="phone" type="tel" defaultValue={person.phone ?? ""} className="h-11 text-base" />}
        </Field>
        <Field label={t("form.email")} error={fe?.email}>
          {(p) => <Input {...p} name="email" type="email" defaultValue={person.email ?? ""} className="h-11 text-base" />}
        </Field>
      </div>
      <Field label={t("form.address")}>
        {(p) => <Input {...p} name="address" defaultValue={person.address ?? ""} className="h-11 text-base" />}
      </Field>
      <Field label={t("form.city")}>
        {(p) => <Input {...p} name="city" defaultValue={person.city ?? ""} className="h-11 text-base" />}
      </Field>
      {householdAddress !== undefined && (
        <Field label={t("member.me.householdAddress")} hint={t("member.me.householdHint")}>
          {(p) => <Input {...p} name="householdAddress" defaultValue={householdAddress ?? ""} className="h-11 text-base" />}
        </Field>
      )}
      <Field label={t("member.me.anything")} optional hint={t("member.me.anythingHint")}>
        {(p) => <Textarea {...p} name="note" rows={2} maxLength={500} />}
      </Field>
      <div className="flex gap-2">
        <SubmitButton>{t("member.me.send")}</SubmitButton>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          {t("common.cancel")}
        </Button>
      </div>
    </form>
  );
}

export function SignOut({ slug }: { slug: string }) {
  const t = useT();
  return (
    <form
      action={async (fd) => {
        await clearMemberCache();
        await signOutAction(fd);
      }}
    >
      <input type="hidden" name="slug" value={slug} />
      <SubmitButton variant="secondary">
        <LogOut /> {t("common.signOut")}
      </SubmitButton>
    </form>
  );
}
