"use client";
import { useActionState } from "react";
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
  maritalStatus: string | null;
  weddingAnniversary: string | null;
}>;

export function PersonForm({
  action,
  defaults = {},
  team,
  ministries,
  submitLabel,
  compact,
}: {
  action: (s: ActionState, fd: FormData) => Promise<ActionState>;
  defaults?: PersonDefaults;
  team: { id: string; name: string }[];
  ministries: string[];
  submitLabel: string;
  compact?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const fe = state?.fieldErrors;
  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" error={fe?.firstName}>
          {(p) => <Input {...p} name="firstName" defaultValue={defaults.firstName} required autoComplete="off" />}
        </Field>
        <Field label="Last name" error={fe?.lastName}>
          {(p) => <Input {...p} name="lastName" defaultValue={defaults.lastName} autoComplete="off" />}
        </Field>
        <Field label="Phone" hint="Include the country code for WhatsApp, e.g. +234…" error={fe?.phone} optional>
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
        <Field label="Assigned leader" optional>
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
            <Field label="Date of birth" optional error={fe?.dateOfBirth}>
              {(p) => <Input {...p} name="dateOfBirth" type="date" defaultValue={defaults.dateOfBirth ?? ""} />}
            </Field>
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
            <Field label="Wedding anniversary" optional error={fe?.weddingAnniversary}>
              {(p) => <Input {...p} name="weddingAnniversary" type="date" defaultValue={defaults.weddingAnniversary ?? ""} />}
            </Field>
          </div>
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
      <Checkbox name="whatsappOptIn" defaultChecked={defaults.whatsappOptIn} label="Happy to receive WhatsApp messages" />
      <div className="sticky bottom-0 -mx-5 flex justify-end border-t border-sand-200 bg-surface px-5 pt-4 sm:static sm:mx-0 sm:border-0 sm:px-0 sm:pt-0">
        <SubmitButton className="w-full sm:w-auto" pendingLabel="Saving…">
          {submitLabel}
        </SubmitButton>
      </div>
    </form>
  );
}
