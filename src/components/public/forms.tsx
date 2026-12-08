"use client";
import { Heart } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import { submitConnectCard, submitPrayerRequest } from "@/app/c/[slug]/actions";
import { DateParts } from "@/components/ui/date-parts";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { useT } from "@/i18n/client";
import { MARITAL_STATUSES } from "@/lib/constants";

/** Saved in English (what the team sees); shown in the visitor's language. */
const HOW_HEARD = [
  ["A friend or family member", "public.connect.heard.friend"],
  ["Social media", "public.connect.heard.social"],
  ["Walked past", "public.connect.heard.walked"],
  ["Google search", "public.connect.heard.google"],
  ["Online service", "public.connect.heard.online"],
  ["An event", "public.connect.heard.event"],
  ["Other", "public.connect.heard.other"],
] as const;

export function Hidden({ slug, src }: { slug: string; src?: string }) {
  // Timestamp when the form was shown; used to filter out instant bot submissions.
  const [t] = useState(() => String(Date.now()));
  return (
    <>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="t" value={t} />
      {src && <input type="hidden" name="src" value={src} />}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Leave this empty
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
    </>
  );
}

export function ThankYou({ title, body, slug, other }: { title: string; body: string; slug: string; other: { href: string; label: string } }) {
  return (
    <div className="animate-rise py-6 text-center" role="status">
      <span className="mx-auto grid size-14 place-items-center rounded-full bg-emerald-50 text-emerald-600">
        <Heart className="size-6" />
      </span>
      <h2 className="mt-6 font-serif text-[36px] leading-tight">{title}</h2>
      <p className="mx-auto mt-3 max-w-sm text-[16px] text-sand-600">{body}</p>
      <Link href={`/c/${slug}${other.href}`} className="mt-8 inline-block text-[15px] font-medium text-emerald-700 hover:underline">
        {other.label}
      </Link>
    </div>
  );
}

export function ConnectCard({ slug, church, src }: { slug: string; church: string; src?: string }) {
  const t = useT();
  const [state, action] = useActionState(submitConnectCard, undefined);
  const [prayer, setPrayer] = useState("");
  if (state?.ok) {
    const d = state.data as { name: string };
    return (
      <ThankYou
        slug={slug}
        title={t("public.thanksName", { name: d.name })}
        body={t("public.connect.thanksBody", { church })}
        other={{ href: "/prayer", label: t("public.sharePrayer") }}
      />
    );
  }
  const fe = state?.fieldErrors;
  return (
    <form action={action} className="relative flex flex-col gap-5" noValidate>
      <Hidden slug={slug} src={src} />
      <FormMessage state={state} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t("form.firstName")} error={fe?.firstName}>
          {(p) => <Input {...p} name="firstName" autoComplete="given-name" required className="h-12 text-base" />}
        </Field>
        <Field label={t("form.lastName")} optional error={fe?.lastName}>
          {(p) => <Input {...p} name="lastName" autoComplete="family-name" className="h-12 text-base" />}
        </Field>
      </div>
      <Field label={t("form.phoneWhatsapp")} error={fe?.phone} hint={t("public.connect.phoneHint")}>
        {(p) => <Input {...p} name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+234 803 123 4567" className="h-12 text-base" />}
      </Field>
      <Field label={t("form.email")} optional error={fe?.email}>
        {(p) => <Input {...p} name="email" type="email" autoComplete="email" className="h-12 text-base" />}
      </Field>
      <Field label={t("public.connect.howHeard")} optional>
        {(p) => (
          <Select {...p} name="howHeard" defaultValue="" className="h-12 text-base">
            <option value="">{t("form.chooseOne")}</option>
            {HOW_HEARD.map(([value, key]) => (
              <option key={value} value={value}>
                {t(key)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <AboutYou fe={fe} />
      <fieldset className="flex flex-col gap-2 rounded-lg border border-sand-200 bg-sand-50 p-4">
        <legend className="sr-only">{t("public.connect.preferences")}</legend>
        <Checkbox name="wantsContact" defaultChecked label={t("public.connect.wantsContact")} />
        <Checkbox name="wantsGroup" label={t("public.connect.wantsGroup")} />
        <Checkbox name="whatsappOptIn" defaultChecked label={t("form.whatsappOk")} />
      </fieldset>
      <Field label={t("public.connect.prayer")} optional>
        {(p) => <Textarea {...p} name="prayer" rows={3} value={prayer} onChange={(e) => setPrayer(e.target.value)} className="text-base" maxLength={2000} />}
      </Field>
      {prayer.trim().length > 0 && (
        <Field label={t("public.connect.prayerWho")}>
          {(p) => (
            <Select {...p} name="prayerPrivacy" defaultValue="private" className="h-12 text-base">
              <option value="private">{t("public.connect.privPrivate")}</option>
              <option value="team">{t("prayer.ourTeam")}</option>
              <option value="anonymous">{t("public.connect.privAnon")}</option>
            </Select>
          )}
        </Field>
      )}
      <SubmitButton size="lg" className="h-13 text-base" pendingLabel={t("form.sending")}>
        {t("public.connect.submit")}
      </SubmitButton>
    </form>
  );
}

/** Optional details that help the church care for a visitor (birthdays, anniversaries, where they live). */
function AboutYou({ fe }: { fe?: Record<string, string[] | undefined> }) {
  const t = useT();
  const [marital, setMarital] = useState("");
  return (
    <section className="flex flex-col gap-5 rounded-lg border border-sand-200 p-4 sm:p-5" aria-labelledby="about-you">
      <div>
        <h2 id="about-you" className="text-[15px] font-semibold">
          {t("public.about.title")} <span className="font-normal text-sand-400">{t("form.optional")}</span>
        </h2>
        <p className="mt-0.5 text-[13px] text-sand-500">{t("public.about.intro")}</p>
      </div>
      <DateParts name="dateOfBirth" label={t("public.about.birthday")} size="lg" error={fe?.dateOfBirth} hint={t("public.about.birthdayHint")} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t("public.about.gender")} optional>
          {(p) => (
            <Select {...p} name="gender" defaultValue="" className="h-12 text-base">
              <option value="">{t("form.preferNot")}</option>
              <option value="female">{t("public.about.female")}</option>
              <option value="male">{t("public.about.male")}</option>
            </Select>
          )}
        </Field>
        <Field label={t("public.about.marital")} optional>
          {(p) => (
            <Select {...p} name="maritalStatus" value={marital} onChange={(e) => setMarital(e.target.value)} className="h-12 text-base">
              <option value="">{t("form.preferNot")}</option>
              {MARITAL_STATUSES.map((m) => (
                <option key={m} value={m}>
                  {t(`public.about.marital.${m}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      {marital === "married" && <DateParts name="weddingAnniversary" label={t("public.about.anniversary")} size="lg" error={fe?.weddingAnniversary} />}
      <Field label={t("public.about.area")} optional hint={t("public.about.areaHint")} error={fe?.city}>
        {(p) => <Input {...p} name="city" autoComplete="address-level2" maxLength={100} className="h-12 text-base" />}
      </Field>
      <Field label={t("public.about.homeAddress")} optional error={fe?.address}>
        {(p) => <Input {...p} name="address" autoComplete="street-address" maxLength={300} className="h-12 text-base" />}
      </Field>
    </section>
  );
}

const CATEGORIES = ["general", "health", "family", "provision", "guidance", "salvation", "thanksgiving", "other"] as const;

export function PrayerForm({ slug, church, src }: { slug: string; church: string; src?: string }) {
  const t = useT();
  const [state, action] = useActionState(submitPrayerRequest, undefined);
  const [anonymous, setAnonymous] = useState(false);
  if (state?.ok) {
    const d = state.data as { name: string };
    return (
      <ThankYou
        slug={slug}
        title={d.name ? t("public.thanksName", { name: d.name }) : t("public.thanks")}
        body={t("public.prayer.thanksBody", { church })}
        other={{ href: "/connect", label: t("public.prayer.newHere") }}
      />
    );
  }
  const fe = state?.fieldErrors;
  return (
    <form action={action} className="relative flex flex-col gap-5" noValidate>
      <Hidden slug={slug} src={src} />
      <FormMessage state={state} />
      <Field label={t("public.prayer.request")} error={fe?.body}>
        {(p) => <Textarea {...p} name="body" rows={5} required maxLength={4000} className="text-base" placeholder={t("public.prayer.requestPlaceholder")} />}
      </Field>
      <Field label={t("public.prayer.category")}>
        {(p) => (
          <Select {...p} name="category" defaultValue="general" className="h-12 text-base">
            {CATEGORIES.map((v) => (
              <option key={v} value={v}>
                {t(`prayer.cat.${v}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-[13px] font-medium text-sand-700">{t("prayer.whoMaySee")}</legend>
        {[
          ["private", t("prayer.pastorsOnly"), t("prayer.pastorsOnlyHint")],
          ["team", t("prayer.ourTeam"), t("prayer.ourTeamHint")],
        ].map(([v, l, d]) => (
          <label key={v} className="flex cursor-pointer items-start gap-3 rounded-lg border border-sand-200 bg-surface p-4 has-[:checked]:border-emerald-500 has-[:checked]:ring-3 has-[:checked]:ring-emerald-500/10">
            <input type="radio" name="privacy" value={v} defaultChecked={v === "private"} className="mt-1 size-4 accent-emerald-600" />
            <span>
              <span className="block text-[15px] font-medium">{l}</span>
              <span className="block text-[13px] text-sand-500">{d}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col gap-1 rounded-lg border border-sand-200 bg-sand-50 p-4">
        <Checkbox
          name="anonymous"
          checked={anonymous}
          onChange={(e) => setAnonymous(e.target.checked)}
          label={t("public.prayer.anonymous")}
          description={t("public.prayer.anonymousHint")}
        />
        <Checkbox name="urgent" label={t("prayer.urgent")} />
      </div>
      {!anonymous && (
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("public.prayer.yourName")} optional>
            {(p) => <Input {...p} name="name" autoComplete="name" className="h-12 text-base" />}
          </Field>
          <Field label={t("public.prayer.contact")} optional hint={t("public.prayer.contactHint")} error={fe?.contact}>
            {(p) => <Input {...p} name="contact" autoComplete="tel" className="h-12 text-base" />}
          </Field>
        </div>
      )}
      <SubmitButton size="lg" className="h-13 text-base" pendingLabel={t("form.sending")}>
        {t("prayer.send")}
      </SubmitButton>
    </form>
  );
}
