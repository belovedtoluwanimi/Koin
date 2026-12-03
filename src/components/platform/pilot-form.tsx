"use client";
import { createPilotLinkAction } from "@/app/platform/actions";
import { ActionForm } from "@/components/admin/kit";
import { Field, Input, Select } from "@/components/ui/form";

export function PilotLinkForm({ plans }: { plans: { code: string; name: string }[] }) {
  return (
    <ActionForm action={createPilotLinkAction} submit="Create link">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <Field label="Church or group">{(f) => <Input {...f} name="label" required placeholder="Hope Chapel, Ikeja" />}</Field>
        </div>
        <Field label="Plan">
          {(f) => (
            <Select {...f} name="planCode" defaultValue="enterprise">
              {plans.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Months free">{(f) => <Input {...f} name="freeMonths" type="number" min={1} max={36} defaultValue={12} required />}</Field>
        <Field label="Churches" hint="How many can use it">
          {(f) => <Input {...f} name="maxRedemptions" type="number" min={1} max={100} defaultValue={1} required />}
        </Field>
        <Field label="Link expires" optional>
          {(f) => <Input {...f} name="expiresAt" type="date" />}
        </Field>
      </div>
    </ActionForm>
  );
}
