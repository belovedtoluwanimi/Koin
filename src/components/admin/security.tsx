"use client";
import { churchSecurityAction } from "@/app/w/[org]/(shell)/admin/actions";
import { ActionForm } from "@/components/admin/kit";
import { Field, Select } from "@/components/ui/form";

const POLICIES = [
  { value: "off", label: "Not required", hint: "Each person decides for themselves." },
  { value: "leaders", label: "Owners and administrators", hint: "Anyone who can manage the team, roles, settings, integrations, billing, giving or the audit log." },
  { value: "everyone", label: "Everyone on the team", hint: "Recommended if your team records pastoral care or prayer." },
];

export function ChurchSecurityForm({
  slug,
  requireTwoFactor,
  idleTimeoutMinutes,
  idleOptions,
  youHaveTwoStep,
}: {
  slug: string;
  requireTwoFactor: string;
  idleTimeoutMinutes: number | null;
  idleOptions: { value: string; label: string }[];
  youHaveTwoStep: boolean;
}) {
  return (
    <ActionForm action={churchSecurityAction} values={{ slug }} submit="Save security settings">
      {(state) => (
        <div className="grid gap-6 md:grid-cols-2">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-[15px] font-semibold">Require two-step verification for</legend>
            {POLICIES.map((p) => (
              <label key={p.value} className="flex cursor-pointer items-start gap-3 rounded-lg border border-sand-200 p-3 has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50/50">
                <input type="radio" name="requireTwoFactor" value={p.value} defaultChecked={requireTwoFactor === p.value} className="mt-1 accent-emerald-600" />
                <span>
                  <span className="block text-[14px] font-medium">{p.label}</span>
                  <span className="block text-[13px] text-sand-500">{p.hint}</span>
                </span>
              </label>
            ))}
            {!youHaveTwoStep && (
              <p className="text-[13px] text-warning">
                Turn on two-step verification for your own account first (<a href="/account/security" className="underline">Your account → Security</a>), so you can&apos;t
                lock yourself out.
              </p>
            )}
            <p className="text-[13px] text-sand-500">People who must use it but haven&apos;t set it up are asked to do so the next time they open KOIN.</p>
          </fieldset>
          <div className="flex flex-col gap-2">
            <p className="mb-2 text-[15px] font-semibold">Automatic sign-out</p>
            <Field label="Sign people out after this long without using KOIN" hint="Useful when volunteers use shared computers, such as at the welcome desk." error={state?.fieldErrors?.idleTimeoutMinutes}>
              {(p) => (
                <Select {...p} name="idleTimeoutMinutes" defaultValue={idleTimeoutMinutes === null ? "" : String(idleTimeoutMinutes)}>
                  {idleOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
        </div>
      )}
    </ActionForm>
  );
}
