"use client";
import { useActionState } from "react";
import { inviteAction } from "@/app/w/[org]/(shell)/admin/actions";
import {
  setupFollowUpAction,
  setupInfoAction,
  setupLogoAction,
  setupMinistriesAction,
  setupPathwayAction,
  setupSizeAction,
} from "@/app/w/[org]/setup/actions";
import { ActionForm, CopyField, Hidden } from "@/components/admin/kit";
import { LogoForm, MinistriesForm, ProfileFields, SizeTypeFields, StagesEditor, type OrgProfile } from "@/components/admin/organization";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton } from "@/components/ui/form";
import type { StageMilestone } from "@/lib/constants";

export function InfoStep({ slug, org }: { slug: string; org: OrgProfile }) {
  return (
    <ActionForm action={setupInfoAction} values={{ slug }} submit="Continue">
      {(state) => <ProfileFields org={org} state={state} social={false} />}
    </ActionForm>
  );
}

export function LogoStep({ slug, logoUrl }: { slug: string; logoUrl: string | null }) {
  return <LogoForm slug={slug} logoUrl={logoUrl} action={setupLogoAction} compact />;
}

export function SizeStep({ slug, org }: { slug: string; org: Pick<OrgProfile, "size" | "churchType"> }) {
  return (
    <ActionForm action={setupSizeAction} values={{ slug }} submit="Continue">
      <SizeTypeFields org={org} />
    </ActionForm>
  );
}

export function InviteStep({ slug, roles }: { slug: string; roles: { id: string; name: string }[] }) {
  const [state, action] = useActionState(inviteAction, undefined);
  const link = (state?.data as { link?: string } | undefined)?.link;
  return (
    <form action={action} className="flex flex-col gap-4" key={state?.ok ? `sent-${link}` : "form"}>
      <Hidden values={{ slug }} />
      <FormMessage state={state} />
      {link && <CopyField value={link} label="Invitation link" />}
      <div className="grid gap-3 sm:grid-cols-[1fr_200px_auto] sm:items-end">
        <Field label="Email">{(p) => <Input {...p} name="email" type="email" required placeholder="pastor@yourchurch.org" autoComplete="off" />}</Field>
        <Field label="Role">
          {(p) => (
            <Select {...p} name="roleId" defaultValue={roles.find((r) => r.name === "Pastor")?.id}>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <SubmitButton variant="secondary" pendingLabel="Inviting…">
          Invite
        </SubmitButton>
      </div>
    </form>
  );
}

export function MinistriesStep({ slug, selected, options }: { slug: string; selected: string[]; options: string[] }) {
  return <MinistriesForm slug={slug} selected={selected} options={options} action={setupMinistriesAction} submit="Continue" />;
}

export function FollowUpStep({ slug, stages, dueHours, automationOn }: { slug: string; stages: { id: string; name: string; milestone: StageMilestone | null }[]; dueHours: number; automationOn: boolean }) {
  return (
    <StagesEditor slug={slug} stages={stages} action={setupFollowUpAction} submit="Continue">
      <div className="mt-2 grid gap-4 border-t border-sand-200 pt-5">
        <Field label="Aim to contact new visitors within" hint="hours — overdue visitors are surfaced on your dashboard">
          {(p) => <Input {...p} name="followUpDueHours" type="number" min={1} max={336} defaultValue={dueHours} className="max-w-32" />}
        </Field>
        <Checkbox
          name="automation"
          defaultChecked={automationOn}
          label="Welcome every new visitor automatically"
          description="Assign a follow-up officer in turn, queue a welcome message and create a welcome-call task. You can fine-tune this later."
        />
      </div>
    </StagesEditor>
  );
}

export function PathwayStep({ slug, hasPathway }: { slug: string; hasPathway: boolean }) {
  return (
    <ActionForm action={setupPathwayAction} values={{ slug }} submit={hasPathway ? "Continue" : "Create Foundations pathway"} />
  );
}
