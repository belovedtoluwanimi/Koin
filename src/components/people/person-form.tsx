"use client";
import { useActionState } from "react";
import { DateParts } from "@/components/ui/date-parts";
import type { ActionState } from "@/components/ui/form";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { label, MARITAL_STATUSES, PERSON_STATUSES } from "@/lib/constants";

export type PersonDefaults = Partial<{
  firstName: string;
  lastName: string;
  preferredName: string | null;
  email: string | null;
  phone: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  address: string | null;
  city: string | null;
  status: string;
  firstVisitAt: string | null;
  joinedAt: string | null;
  faithDecisionAt: string | null;
  assignedLeaderId: string | null;
  tags: string[];
  ministries: string[];
  notes: string | null;
  whatsappOptIn: boolean;
  smsOptIn: boolean;
  /** Set when they replied STOP on WhatsApp: only they can opt back in. */
  whatsappOptOutAt?: Date | string | null;
  maritalStatus: string | null;
  weddingAnniversary: string | null;
  membershipNumber: string | null;
  custom: Record<string, string | number | boolean>;
}>;

/** One of the church's own profile fields, as the form shows it. */
export type FormCustomField = { id: string; label: string; type: string; options: string[] };

function CustomInput({ field, value, error }: { field: FormCustomField; value: string | number | boolean | undefined; error?: string[] }) {
  const name = `custom.${field.id}`;
  const text = value === undefined ? "" : field.type === "yes_no" ? (value ? "yes" : "no") : String(value);
  return (
    <Field label={field.label} optional error={error}>
      {(p) =>
        field.type === "select" || field.type === "yes_no" ? (
          <Select {...p} name={name} defaultValue={text}>
            <option value="">—</option>
            {(field.type === "yes_no" ? ["yes", "no"] : field.options).map((o) => (
              <option key={o} value={o}>
                {field.type === "yes_no" ? (o === "yes" ? "Yes" : "No") : o}
              </option>
            ))}
            {/* A choice that's since been removed stays selectable, so saving doesn't lose it silently. */}
            {field.type === "select" && text && !field.options.includes(text) && <option value={text}>{text}</option>}
          </Select>
        ) : (
          <Input
            {...p}
            name={name}
            type={field.type === "date" ? "date" : field.type === "number" ? "number" : "text"}
            step={field.type === "number" ? "any" : undefined}
            maxLength={field.type === "text" ? 300 : undefined}
            defaultValue={text}
          />
        )
      }
    </Field>
  );
}

export function PersonForm({
  action,
  defaults = {},
  team,
  ministries,
  submitLabel,
  compact,
  customFields = [],
  autoNumber,
}: {
  action: (s: ActionState, fd: FormData) => Promise<ActionState>;
  defaults?: PersonDefaults;
  team: { id: string; name: string }[];
  ministries: string[];
  submitLabel: string;
  compact?: boolean;
  customFields?: FormCustomField[];
  /** The church numbers new members automatically. */
  autoNumber?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const fe = state?.fieldErrors;
  const duplicates = ((state?.data as { duplicates?: { id: string; name: string; reason: string; phone: string | null; email: string | null }[] } | undefined)?.duplicates ?? []);
  // Only shown after the server answers, so this runs in the browser.
  const peopleBase = `${typeof window === "undefined" ? "" : (window.location.pathname.match(/^\/w\/[^/]+/)?.[0] ?? "")}/people`;
  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <FormMessage state={state} />
      {duplicates.length > 0 && (
        <div className="rounded-md border border-warning/30 bg-warning-soft p-3 text-sm" data-testid="possible-duplicates">
          <p className="mb-2 font-medium">Already in KOIN?</p>
          <ul className="mb-2 flex flex-col gap-1">
            {duplicates.map((d) => (
              <li key={d.id}>
                <a href={`${peopleBase}/${d.id}`} className="font-medium text-emerald-700 hover:underline">
                  {d.name}
                </a>{" "}
                <span className="text-sand-600">
                  · {d.reason}
                  {d.phone && ` · ${d.phone}`}
                  {d.email && ` · ${d.email}`}
                </span>
              </li>
            ))}
          </ul>
          <Checkbox name="confirmDuplicate" label="This is a different person. Add them anyway." />
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" error={fe?.firstName}>
          {(p) => <Input {...p} name="firstName" defaultValue={defaults.firstName} required autoComplete="off" />}
        </Field>
        <Field label="Last name" error={fe?.lastName}>
          {(p) => <Input {...p} name="lastName" defaultValue={defaults.lastName} autoComplete="off" />}
        </Field>
        <Field label="Phone" hint="Local numbers like 0803 123 4567 are fine." error={fe?.phone} optional>
          {(p) => <Input {...p} name="phone" type="tel" inputMode="tel" defaultValue={defaults.phone ?? ""} />}
        </Field>
        <Field label="Email" error={fe?.email} optional>
          {(p) => <Input {...p} name="email" type="email" defaultValue={defaults.email ?? ""} />}
        </Field>
        <Field label="Status">
          {(p) => (
            <Select {...p} name="status" defaultValue={defaults.status ?? "visitor"}>
              {PERSON_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Follow-up person" optional hint="Leave empty and KOIN assigns someone from the follow-up team.">
          {(p) => (
            <Select {...p} name="assignedLeaderId" defaultValue={defaults.assignedLeaderId ?? ""}>
              <option value="">No one yet</option>
              {team.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      {!compact && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="First visit" optional error={fe?.firstVisitAt}>
              {(p) => <Input {...p} name="firstVisitAt" type="date" defaultValue={defaults.firstVisitAt ?? ""} />}
            </Field>
            <Field label="Became a member" optional error={fe?.joinedAt}>
              {(p) => <Input {...p} name="joinedAt" type="date" defaultValue={defaults.joinedAt ?? ""} />}
            </Field>
            <Field label="Faith decision" optional hint="Helps us invite them into discipleship." error={fe?.faithDecisionAt}>
              {(p) => <Input {...p} name="faithDecisionAt" type="date" defaultValue={defaults.faithDecisionAt ?? ""} />}
            </Field>
            <DateParts name="dateOfBirth" label="Date of birth" defaultValue={defaults.dateOfBirth} error={fe?.dateOfBirth} />
            <Field label="Preferred name" optional>
              {(p) => <Input {...p} name="preferredName" defaultValue={defaults.preferredName ?? ""} />}
            </Field>
            <Field label="Gender" optional>
              {(p) => (
                <Select {...p} name="gender" defaultValue={defaults.gender ?? ""}>
                  <option value="">Prefer not to say</option>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                </Select>
              )}
            </Field>
            <Field label="Marital status" optional error={fe?.maritalStatus}>
              {(p) => (
                <Select {...p} name="maritalStatus" defaultValue={defaults.maritalStatus ?? ""}>
                  <option value="">Not recorded</option>
                  {MARITAL_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {label(s)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <DateParts name="weddingAnniversary" label="Wedding anniversary" defaultValue={defaults.weddingAnniversary} error={fe?.weddingAnniversary} />
            <Field
              label="Membership number"
              optional
              hint={autoNumber && !defaults.membershipNumber ? "Leave blank: they get the next number when they become a member." : undefined}
              error={fe?.membershipNumber}
            >
              {(p) => <Input {...p} name="membershipNumber" maxLength={30} defaultValue={defaults.membershipNumber ?? ""} />}
            </Field>
          </div>
          {customFields.length > 0 && (
            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className="mb-2 text-[13px] font-medium text-sand-700">More about them</legend>
              <input type="hidden" name="customShown" value="1" />
              {customFields.map((f) => (
                <CustomInput key={f.id} field={f} value={defaults.custom?.[f.id]} error={fe?.[`custom.${f.id}`]} />
              ))}
            </fieldset>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Address" optional>
              {(p) => <Input {...p} name="address" defaultValue={defaults.address ?? ""} autoComplete="street-address" />}
            </Field>
            <Field label="City / area" optional>
              {(p) => <Input {...p} name="city" defaultValue={defaults.city ?? ""} />}
            </Field>
          </div>
          <Field label="Tags" hint="Comma separated, e.g. volunteer, student" optional error={fe?.tags}>
            {(p) => <Input {...p} name="tags" defaultValue={(defaults.tags ?? []).join(", ")} />}
          </Field>
          {ministries.length > 0 && (
            <fieldset>
              <legend className="mb-2 text-[13px] font-medium text-sand-700">Ministries</legend>
              <div className="flex flex-wrap gap-2">
                {ministries.map((m) => (
                  <label key={m} className="cursor-pointer">
                    <input type="checkbox" name="ministries" value={m} defaultChecked={defaults.ministries?.includes(m)} className="peer sr-only" />
                    <span className="inline-flex h-8 items-center rounded-full border border-sand-200 bg-surface px-3 text-[13px] text-sand-700 transition-colors peer-checked:border-emerald-600 peer-checked:bg-emerald-50 peer-checked:text-emerald-800 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500">
                      {m}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <Field label="Notes" hint="General notes only. Pastoral notes belong in a private care case." optional>
            {(p) => <Textarea {...p} name="notes" defaultValue={defaults.notes ?? ""} rows={3} />}
          </Field>
        </>
      )}
      {defaults.whatsappOptOutAt ? (
        <Checkbox
          name="whatsappOptIn"
          disabled
          defaultChecked={false}
          label="Happy to receive WhatsApp messages"
          description="They replied STOP on WhatsApp. Only they can turn messages back on, by replying START."
        />
      ) : (
        <Checkbox name="whatsappOptIn" defaultChecked={defaults.whatsappOptIn} label="Happy to receive WhatsApp messages" />
      )}
      {!compact && <Checkbox name="smsOptIn" defaultChecked={defaults.smsOptIn} label="Happy to receive SMS" description="Used when your church sends SMS, or when WhatsApp can't reach them." />}
      <div className="sticky bottom-0 -mx-5 flex justify-end border-t border-sand-200 bg-surface px-5 pt-4 sm:static sm:mx-0 sm:border-0 sm:px-0 sm:pt-0">
        <SubmitButton className="w-full sm:w-auto" pendingLabel="Saving…">
          {submitLabel}
        </SubmitButton>
      </div>
    </form>
  );
}
