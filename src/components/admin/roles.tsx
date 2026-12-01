"use client";
import { Lock, Pencil, Plus, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { deleteRoleAction, saveRoleAction } from "@/app/w/[org]/(shell)/admin/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, SubmitButton, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { Badge, Card } from "@/components/ui/primitives";
import { PERMISSION_GROUPS } from "@/lib/permissions";
import { plural } from "@/lib/utils";
import { ConfirmAction, Hidden, useDialogAction } from "./kit";

export type RoleRow = {
  id: string;
  name: string;
  description: string | null;
  systemKey: string | null;
  isOwner: boolean;
  members: number;
  permissions: string[];
};

function RoleEditor({ slug, role, trigger, viewerPerms, viewerIsOwner }: { slug: string; role?: RoleRow; trigger: React.ReactNode; viewerPerms: string[]; viewerIsOwner: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useDialogAction(saveRoleAction, setOpen);
  const mine = new Set(viewerPerms);
  const has = new Set(role?.permissions ?? []);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        title={role ? `Edit ${role.name}` : "Create a custom role"}
        description="Choose exactly what this role can see and do. Access is enforced on the server, not just hidden in the interface."
        size="lg"
      >
        <form action={action} className="flex flex-col gap-5" key={open ? "o" : "c"}>
          <Hidden values={{ slug, id: role?.id ?? "" }} />
          <FormMessage state={state?.error ? state : undefined} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Role name">{(p) => <Input {...p} name="name" defaultValue={role?.name} required maxLength={60} placeholder="e.g. Hospitality Lead" />}</Field>
            <Field label="Description" optional>
              {(p) => <Textarea {...p} name="description" defaultValue={role?.description ?? ""} rows={1} className="min-h-10" maxLength={200} />}
            </Field>
          </div>
          {PERMISSION_GROUPS.map((g) => (
            <fieldset key={g.module}>
              <legend className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-sand-500">{g.label}</legend>
              <div className="grid gap-1 sm:grid-cols-2">
                {g.permissions.map((p) => {
                  const locked = !viewerIsOwner && !mine.has(p.key) && !has.has(p.key);
                  return (
                    <label key={p.key} className="flex cursor-pointer items-start gap-3 rounded-md px-2 py-2 hover:bg-sand-50 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
                      <input type="checkbox" name="permissions" value={p.key} defaultChecked={has.has(p.key)} disabled={locked} className="mt-0.5 size-[18px] shrink-0 accent-emerald-600" />
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-1.5 text-sm text-ink">
                          {p.label}
                          {"sensitive" in p && p.sensitive && <Badge tone="warning">Sensitive</Badge>}
                        </span>
                        <span className="block text-[12px] text-sand-500">{locked ? "You can only grant permissions you hold." : p.description}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <div className="sticky bottom-0 -mx-5 -mb-5 flex justify-end gap-2 border-t border-sand-200 bg-surface px-5 py-3">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton>{role ? "Save role" : "Create role"}</SubmitButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CreateRoleButton(props: { slug: string; viewerPerms: string[]; viewerIsOwner: boolean }) {
  return (
    <RoleEditor
      {...props}
      trigger={
        <Button>
          <Plus /> New role
        </Button>
      }
    />
  );
}

export function RolesList({ slug, roles, viewerPerms, viewerIsOwner }: { slug: string; roles: RoleRow[]; viewerPerms: string[]; viewerIsOwner: boolean }) {
  const total = PERMISSION_GROUPS.reduce((a, g) => a + g.permissions.length, 0);
  const groups = (perms: string[]) =>
    PERMISSION_GROUPS.filter((g) => g.permissions.some((p) => perms.includes(p.key))).map((g) => g.label);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {roles.map((r) => (
        <Card key={r.id} className="flex flex-col p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="flex items-center gap-2 text-[15px] font-semibold">
                {r.isOwner ? <Lock className="size-4 text-sand-500" /> : <ShieldCheck className="size-4 text-emerald-600" />}
                {r.name}
              </h3>
              <p className="mt-1 text-[13px] text-sand-500">{r.description || "Custom role"}</p>
            </div>
            <Badge tone={r.systemKey ? "neutral" : "emerald"}>{r.systemKey ? "Built-in" : "Custom"}</Badge>
          </div>
          <p className="mt-4 text-[13px] text-sand-600">
            {r.isOwner ? "Full access to everything" : `${r.permissions.length} of ${total} permissions`} · {plural(r.members, "member")}
          </p>
          {!r.isOwner && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {groups(r.permissions).map((g) => (
                <span key={g} className="rounded bg-sand-100 px-1.5 py-0.5 text-[11px] text-sand-600">
                  {g}
                </span>
              ))}
            </div>
          )}
          <div className="mt-auto flex items-center gap-1 pt-4">
            {r.isOwner ? (
              <p className="text-xs text-sand-400">The Owner role always has full access and can&apos;t be edited.</p>
            ) : (
              <>
                <RoleEditor
                  slug={slug}
                  role={r}
                  viewerPerms={viewerPerms}
                  viewerIsOwner={viewerIsOwner}
                  trigger={
                    <Button variant="secondary" size="sm">
                      <Pencil /> Edit permissions
                    </Button>
                  }
                />
                {!r.systemKey && (
                  <ConfirmAction
                    action={deleteRoleAction}
                    values={{ slug, id: r.id }}
                    trigger={<span className="text-danger">Delete</span>}
                    title={`Delete "${r.name}"?`}
                    description={r.members > 0 ? "Move its team members to another role first." : "This role isn't assigned to anyone. Deleting it can't be undone."}
                    confirmLabel="Delete role"
                  />
                )}
              </>
            )}
          </div>
        </Card>
      ))}
    </div>
  );
}
