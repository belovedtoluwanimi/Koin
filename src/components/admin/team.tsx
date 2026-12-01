"use client";
import { KeyRound, MailPlus, UserCog } from "lucide-react";
import { useActionState, useMemo, useState } from "react";
import { changeRoleAction, inviteAction, memberStatusAction, overridesAction, revokeInviteAction } from "@/app/w/[org]/(shell)/admin/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, SubmitButton } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { Avatar, Badge, Card, EmptyState } from "@/components/ui/primitives";
import { PERMISSION_GROUPS } from "@/lib/permissions";
import { cn, formatDate, relative } from "@/lib/utils";
import { ConfirmAction, CopyField, Hidden, useDialogAction } from "./kit";

export type TeamMember = {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  status: "active" | "suspended" | "removed";
  title: string | null;
  roleId: string;
  roleName: string;
  isOwner: boolean;
  granted: string[];
  revoked: string[];
  lastActiveAt: Date | null;
};
export type Invite = { id: string; email: string; roleName: string; expiresAt: Date };
export type RoleOption = { id: string; name: string; isOwner: boolean; permissions: string[] };

type Props = {
  slug: string;
  members: TeamMember[];
  pending: Invite[];
  roles: RoleOption[];
  selfUserId: string;
  viewerIsOwner: boolean;
  canRoles: boolean;
  canPerms: boolean;
};

export function InviteDialog({ slug, roles, viewerIsOwner }: { slug: string; roles: RoleOption[]; viewerIsOwner: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(inviteAction, undefined);
  const link = (state?.data as { link?: string; emailed?: boolean } | undefined)?.link;
  const choices = roles.filter((r) => viewerIsOwner || !r.isOwner);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <MailPlus /> Invite someone
        </Button>
      </DialogTrigger>
      <DialogContent title="Invite to your team" description="They'll get access based on the role you choose. You can fine-tune permissions later.">
        <form action={action} className="flex flex-col gap-4" key={open ? "open" : "closed"}>
          <Hidden values={{ slug }} />
          <FormMessage state={state} />
          {link && <CopyField value={link} label="Invitation link" />}
          <Field label="Email address" error={state?.fieldErrors?.form}>
            {(p) => <Input {...p} name="email" type="email" required placeholder="name@yourchurch.org" autoComplete="off" />}
          </Field>
          <Field label="Role">
            {(p) => (
              <Select {...p} name="roleId" defaultValue={choices.find((r) => r.name === "Follow-Up Leader")?.id ?? choices[0]?.id}>
                {choices.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {state?.ok ? "Done" : "Cancel"}
            </Button>
            <SubmitButton pendingLabel="Inviting…">{state?.ok ? "Invite another" : "Send invitation"}</SubmitButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RoleDialog({ slug, member, roles, viewerIsOwner }: { slug: string; member: TeamMember; roles: RoleOption[]; viewerIsOwner: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useDialogAction(changeRoleAction, setOpen);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          <UserCog /> Role
        </Button>
      </DialogTrigger>
      <DialogContent title={`Change ${member.name}'s role`} size="sm">
        <form action={action} className="flex flex-col gap-4">
          <Hidden values={{ slug, membershipId: member.membershipId }} />
          <FormMessage state={state?.error ? state : undefined} />
          <Field label="Role">
            {(p) => (
              <Select {...p} name="roleId" defaultValue={member.roleId}>
                {roles
                  .filter((r) => viewerIsOwner || !r.isOwner)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
              </Select>
            )}
          </Field>
          <p className="text-[13px] text-sand-500">This change is recorded in the audit log.</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton>Save role</SubmitButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PermissionsDialog({ slug, member, role }: { slug: string; member: TeamMember; role: RoleOption | undefined }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useDialogAction(overridesAction, setOpen);
  const fromRole = useMemo(() => new Set(role?.permissions ?? []), [role]);
  const initial = useMemo(() => {
    const s = new Set(fromRole);
    member.granted.forEach((p) => s.add(p));
    member.revoked.forEach((p) => s.delete(p));
    return s;
  }, [fromRole, member]);
  const [checked, setChecked] = useState(initial);
  const grant = [...checked].filter((p) => !fromRole.has(p));
  const revoke = [...fromRole].filter((p) => !checked.has(p));
  const overrides = member.granted.length + member.revoked.length;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setChecked(new Set(initial));
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          <KeyRound /> Permissions{overrides > 0 && <span className="text-emerald-700">·{overrides}</span>}
        </Button>
      </DialogTrigger>
      <DialogContent
        title={`${member.name}'s permissions`}
        description={`Starts from the ${member.roleName} role. Changes here apply only to ${member.name.split(" ")[0]}.`}
        size="lg"
      >
        <form action={action} className="flex flex-col gap-5">
          <Hidden values={{ slug, membershipId: member.membershipId }} />
          {grant.map((p) => (
            <input key={`g-${p}`} type="hidden" name="grant" value={p} />
          ))}
          {revoke.map((p) => (
            <input key={`r-${p}`} type="hidden" name="revoke" value={p} />
          ))}
          <FormMessage state={state?.error ? state : undefined} />
          {PERMISSION_GROUPS.map((g) => (
            <fieldset key={g.module}>
              <legend className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-sand-500">{g.label}</legend>
              <div className="grid gap-1 sm:grid-cols-2">
                {g.permissions.map((p) => {
                  const on = checked.has(p.key);
                  const changed = on !== fromRole.has(p.key);
                  return (
                    <label key={p.key} className={cn("flex cursor-pointer items-start gap-3 rounded-md px-2 py-2 hover:bg-sand-50", changed && "bg-emerald-50/60")}>
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={(e) => {
                          const next = new Set(checked);
                          if (e.target.checked) next.add(p.key);
                          else next.delete(p.key);
                          setChecked(next);
                        }}
                        className="mt-0.5 size-[18px] shrink-0 accent-emerald-600"
                      />
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-1.5 text-sm text-ink">
                          {p.label}
                          {"sensitive" in p && p.sensitive && <Badge tone="warning">Sensitive</Badge>}
                          {changed && <Badge tone="emerald">{on ? "Granted" : "Revoked"}</Badge>}
                        </span>
                        <span className="block text-[12px] text-sand-500">{p.description}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <div className="sticky bottom-0 -mx-5 -mb-5 flex items-center justify-between gap-2 border-t border-sand-200 bg-surface px-5 py-3">
            <span className="text-[13px] text-sand-500">
              {grant.length} granted · {revoke.length} revoked
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setChecked(new Set(fromRole))}>
                Reset to role
              </Button>
              <SubmitButton>Save</SubmitButton>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function TeamManager({ slug, members, pending, roles, selfUserId, viewerIsOwner, canRoles, canPerms }: Props) {
  return (
    <div className="flex flex-col gap-8">
      <Card>
        <ul className="divide-y divide-sand-100">
          {members.map((m) => {
            const self = m.userId === selfUserId;
            const manageable = !self && (!m.isOwner || viewerIsOwner);
            return (
              <li key={m.membershipId} className="flex flex-col gap-3 p-4 sm:p-5 md:flex-row md:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar name={m.name} />
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-[15px] font-medium text-ink">
                      <span className="truncate">{m.name}</span>
                      {self && <span className="text-xs font-normal text-sand-400">You</span>}
                      {m.status === "suspended" && <Badge tone="warning">Suspended</Badge>}
                    </p>
                    <p className="truncate text-[13px] text-sand-500">
                      {m.email}
                      {m.title && ` · ${m.title}`}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 md:w-56 md:shrink-0">
                  <Badge tone={m.isOwner ? "dark" : "neutral"}>{m.roleName}</Badge>
                  <span className="text-xs text-sand-500">{m.lastActiveAt ? `Active ${relative(m.lastActiveAt)}` : "Not active yet"}</span>
                </div>
                <div className="-ml-2 flex flex-wrap items-center gap-0 sm:gap-1 md:ml-0 md:w-[360px] md:flex-nowrap md:justify-end">
                  {manageable ? (
                    <>
                      {canRoles && <RoleDialog slug={slug} member={m} roles={roles} viewerIsOwner={viewerIsOwner} />}
                      {canPerms && !m.isOwner && <PermissionsDialog slug={slug} member={m} role={roles.find((r) => r.id === m.roleId)} />}
                      {m.status === "active" ? (
                        <ConfirmAction
                          action={memberStatusAction}
                          values={{ slug, membershipId: m.membershipId, status: "suspended" }}
                          trigger="Suspend"
                          title={`Suspend ${m.name}?`}
                          description="They'll immediately lose access to this church's workspace. Their history stays intact and you can restore access anytime."
                          confirmLabel="Suspend access"
                        />
                      ) : (
                        <ConfirmAction
                          action={memberStatusAction}
                          values={{ slug, membershipId: m.membershipId, status: "active" }}
                          trigger="Restore"
                          title={`Restore ${m.name}'s access?`}
                          description="They'll regain access with their current role and permissions."
                          confirmLabel="Restore access"
                          variant="primary"
                        />
                      )}
                      <ConfirmAction
                        action={memberStatusAction}
                        values={{ slug, membershipId: m.membershipId, status: "removed" }}
                        trigger={<span className="text-danger">Remove</span>}
                        title={`Remove ${m.name} from your team?`}
                        description="They'll lose access right away. Work they've recorded stays in your church's history. You can invite them again later."
                        confirmLabel="Remove from team"
                      />
                    </>
                  ) : (
                    <span className="px-2 text-xs text-sand-400">{self ? "Ask another admin to change your access" : "Only owners can change owners"}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>

      <section aria-labelledby="pending">
        <h2 id="pending" className="mb-3 text-[13px] font-semibold uppercase tracking-[0.08em] text-sand-500">
          Pending invitations
        </h2>
        {pending.length === 0 ? (
          <Card>
            <EmptyState title="No pending invitations" description="Invite pastors, follow-up officers, prayer and care teams so the work is shared." />
          </Card>
        ) : (
          <Card>
            <ul className="divide-y divide-sand-100">
              {pending.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-3 p-4 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{i.email}</p>
                    <p className="text-[13px] text-sand-500">
                      {i.roleName} · expires {formatDate(i.expiresAt, { short: true })}
                    </p>
                  </div>
                  <ConfirmAction
                    action={revokeInviteAction}
                    values={{ slug, id: i.id }}
                    trigger="Revoke"
                    title="Revoke this invitation?"
                    description={`The link sent to ${i.email} will stop working.`}
                    confirmLabel="Revoke invitation"
                  />
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>
    </div>
  );
}
