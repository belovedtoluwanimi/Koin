"use client";
import { ActionForm } from "@/components/admin/kit";
import { Field, Input, Select } from "@/components/ui/form";
import { addAdminAction, createNetworkAction, joinNetworkAction, renameNetworkAction } from "@/app/networks/actions";

export function CreateNetworkForm({ slug }: { slug: string }) {
  return (
    <ActionForm action={createNetworkAction} values={{ slug }} submit="Start the network">
      <Field label="Network name" hint="For example: Grace City Churches, or Lagos Mainland District.">
        {(p) => <Input {...p} name="name" required maxLength={100} />}
      </Field>
    </ActionForm>
  );
}

export function JoinNetworkForm({ token, network, churches }: { token: string; network: string; churches: { slug: string; name: string }[] }) {
  return (
    <ActionForm action={joinNetworkAction} values={{ token }} submit={`Join ${network}`} className="mt-6">
      <Field label="Church">
        {(p) => (
          <Select {...p} name="church" defaultValue={churches[0]?.slug}>
            {churches.map((o) => (
              <option key={o.slug} value={o.slug}>
                {o.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
    </ActionForm>
  );
}

export function AddAdminForm({ ids }: { ids: Record<string, string> }) {
  return (
    <ActionForm action={addAdminAction} values={ids} submit="Add admin" className="mt-4">
      <Field label="Email">{(p) => <Input {...p} name="email" type="email" required />}</Field>
    </ActionForm>
  );
}

export function RenameNetworkForm({ ids, name }: { ids: Record<string, string>; name: string }) {
  return (
    <ActionForm action={renameNetworkAction} values={ids} submit="Save" className="mt-3">
      <Field label="Network name">{(p) => <Input {...p} name="name" defaultValue={name} required maxLength={100} />}</Field>
    </ActionForm>
  );
}
