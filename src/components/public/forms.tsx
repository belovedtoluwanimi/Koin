"use client";
import { Heart } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import { submitConnectCard, submitPrayerRequest } from "@/app/c/[slug]/actions";
import { DateParts } from "@/components/ui/date-parts";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { MARITAL_STATUSES } from "@/lib/constants";

const HOW_HEARD = ["A friend or family member", "Social media", "Walked past", "Google search", "Online service", "An event", "Other"];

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
  const [state, action] = useActionState(submitConnectCard, undefined);
  const [prayer, setPrayer] = useState("");
  if (state?.ok) {
    const d = state.data as { name: string };
    return (
      <ThankYou
        slug={slug}
        title={`Thank you, ${d.name}.`}
        body={`Someone from ${church} will be in touch soon. We're really glad you came.`}
        other={{ href: "/prayer", label: "Share a prayer request" }}
      />
    );
  }
  const fe = state?.fieldErrors;
  return (
    <form action={action} className="relative flex flex-col gap-5" noValidate>
      <Hidden slug={slug} src={src} />
      <FormMessage state={state} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="First name" error={fe?.firstName}>
          {(p) => <Input {...p} name="firstName" autoComplete="given-name" required className="h-12 text-base" />}
        </Field>
        <Field label="Last name" optional error={fe?.lastName}>
          {(p) => <Input {...p} name="lastName" autoComplete="family-name" className="h-12 text-base" />}
        </Field>
      </div>
      <Field label="Phone (WhatsApp)" error={fe?.phone} hint="We'll only use this to stay in touch.">
        {(p) => <Input {...p} name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+234 803 123 4567" className="h-12 text-base" />}
      </Field>
      <Field label="Email" optional error={fe?.email}>
        {(p) => <Input {...p} name="email" type="email" autoComplete="email" className="h-12 text-base" />}
      </Field>
      <Field label="How did you hear about us?" optional>
        {(p) => (
          <Select {...p} name="howHeard" defaultValue="" className="h-12 text-base">
            <option value="">Choose one</option>
            {HOW_HEARD.map((h) => (
              <option key={h}>{h}</option>
            ))}
          </Select>
        )}
      </Field>
      <AboutYou fe={fe} />
      <fieldset className="flex flex-col gap-2 rounded-lg border border-sand-200 bg-sand-50 p-4">
        <legend className="sr-only">Preferences</legend>
        <Checkbox name="wantsContact" defaultChecked label="I'd like someone to contact me" />
        <Checkbox name="wantsGroup" label="I'd like to join a small group" />
        <Checkbox name="whatsappOptIn" defaultChecked label="It's okay to message me on WhatsApp" />
      </fieldset>
      <Field label="Is there anything we can pray with you about?" optional>
        {(p) => <Textarea {...p} name="prayer" rows={3} value={prayer} onChange={(e) => setPrayer(e.target.value)} className="text-base" maxLength={2000} />}
      </Field>
      {prayer.trim().length > 0 && (
        <Field label="Who may see your prayer request?">
          {(p) => (
            <Select {...p} name="prayerPrivacy" defaultValue="private" className="h-12 text-base">
              <option value="private">Pastors only (private)</option>
              <option value="team">Our prayer team</option>
              <option value="anonymous">Prayer team, without my name</option>
            </Select>
          )}
        </Field>
      )}
      <SubmitButton size="lg" className="h-13 text-base" pendingLabel="Sending…">
        Send my connect card
      </SubmitButton>
    </form>
  );
}

/** Optional details that help the church care for a visitor (birthdays, anniversaries, where they live). */
function AboutYou({ fe }: { fe?: Record<string, string[] | undefined> }) {
  const [marital, setMarital] = useState("");
  return (
    <section className="flex flex-col gap-5 rounded-lg border border-sand-200 p-4 sm:p-5" aria-labelledby="about-you">
      <div>
        <h2 id="about-you" className="text-[15px] font-semibold">
          A little about you <span className="font-normal text-sand-400">optional</span>
        </h2>
        <p className="mt-0.5 text-[13px] text-sand-500">So we can celebrate with you and connect you with people nearby. Skip anything you&apos;d rather not share.</p>
      </div>
      <DateParts name="dateOfBirth" label="Birthday" size="lg" error={fe?.dateOfBirth} hint="Day and month are enough. The year is optional." />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Gender" optional>
          {(p) => (
            <Select {...p} name="gender" defaultValue="" className="h-12 text-base">
              <option value="">Prefer not to say</option>
              <option value="female">Female</option>
              <option value="male">Male</option>
            </Select>
          )}
        </Field>
        <Field label="Marital status" optional>
          {(p) => (
            <Select {...p} name="maritalStatus" value={marital} onChange={(e) => setMarital(e.target.value)} className="h-12 text-base">
              <option value="">Prefer not to say</option>
              {MARITAL_STATUSES.map((m) => (
                <option key={m} value={m}>
                  {m[0]!.toUpperCase() + m.slice(1)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      {marital === "married" && <DateParts name="weddingAnniversary" label="Wedding anniversary" size="lg" error={fe?.weddingAnniversary} />}
      <Field label="Area you live in" optional hint="For example Lekki, Ikeja or Wuse 2." error={fe?.city}>
        {(p) => <Input {...p} name="city" autoComplete="address-level2" maxLength={100} className="h-12 text-base" />}
      </Field>
      <Field label="Home address" optional error={fe?.address}>
        {(p) => <Input {...p} name="address" autoComplete="street-address" maxLength={300} className="h-12 text-base" />}
      </Field>
    </section>
  );
}

const CATEGORIES = [
  ["general", "General"],
  ["health", "Health & healing"],
  ["family", "Family"],
  ["provision", "Provision & work"],
  ["guidance", "Guidance"],
  ["salvation", "Someone to know Jesus"],
  ["thanksgiving", "Thanksgiving"],
  ["other", "Other"],
];

export function PrayerForm({ slug, church, src }: { slug: string; church: string; src?: string }) {
  const [state, action] = useActionState(submitPrayerRequest, undefined);
  const [anonymous, setAnonymous] = useState(false);
  if (state?.ok) {
    const d = state.data as { name: string };
    return (
      <ThankYou
        slug={slug}
        title={d.name ? `Thank you, ${d.name}.` : "Thank you."}
        body={`Your prayer request has been received. The ${church} prayer team is standing with you.`}
        other={{ href: "/connect", label: "New here? Fill in a connect card" }}
      />
    );
  }
  const fe = state?.fieldErrors;
  return (
    <form action={action} className="relative flex flex-col gap-5" noValidate>
      <Hidden slug={slug} src={src} />
      <FormMessage state={state} />
      <Field label="Your prayer request" error={fe?.body}>
        {(p) => <Textarea {...p} name="body" rows={5} required maxLength={4000} className="text-base" placeholder="Share as much or as little as you like." />}
      </Field>
      <Field label="Category">
        {(p) => (
          <Select {...p} name="category" defaultValue="general" className="h-12 text-base">
            {CATEGORIES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-[13px] font-medium text-sand-700">Who may see it?</legend>
        {[
          ["private", "Pastors only", "Kept private to the church's pastoral leaders."],
          ["team", "Our prayer team", "So more people can stand with you in prayer."],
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
          label="Share anonymously"
          description="The prayer team will see your request without your name."
        />
        <Checkbox name="urgent" label="This is urgent" />
      </div>
      {!anonymous && (
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Your name" optional>
            {(p) => <Input {...p} name="name" autoComplete="name" className="h-12 text-base" />}
          </Field>
          <Field label="Phone or email" optional hint="If you'd like someone to follow up." error={fe?.contact}>
            {(p) => <Input {...p} name="contact" autoComplete="tel" className="h-12 text-base" />}
          </Field>
        </div>
      )}
      <SubmitButton size="lg" className="h-13 text-base" pendingLabel="Sending…">
        Send prayer request
      </SubmitButton>
    </form>
  );
}
