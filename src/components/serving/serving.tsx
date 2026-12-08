"use client";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, X } from "lucide-react";
import { useActionState, useState, type ReactNode } from "react";
import {
  addBlockoutAction,
  addMembersAction,
  assignAction,
  copyPlanAction,
  deletePositionAction,
  planItemAction,
  removeBlockoutAction,
  removeMemberAction,
  savePlanItemAction,
  savePositionAction,
  saveTeamAction,
  unassignAction,
} from "@/app/w/[org]/(shell)/serving/actions";
import { Hidden, useDialogAction } from "@/components/admin/kit";
import { PersonPicker } from "@/components/app/person-picker";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton, Textarea, type ActionState } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { toast, withToast } from "@/components/ui/toast";

type Action = (s: ActionState, fd: FormData) => Promise<ActionState>;

/** A one-button form: runs the action, shows success as a toast and errors as a toast too. */
function InlineAction({ action, values, label, children, variant = "ghost", size = "icon-sm" }: { action: Action; values: Record<string, string>; label: string; children: ReactNode; variant?: ButtonProps["variant"]; size?: ButtonProps["size"] }) {
  const [, run] = useActionState(async (s: ActionState, fd: FormData) => {
    const r = await action(s, fd);
    if (r?.ok && r.message) toast(r.message);
    if (r?.error) toast(r.error, "error");
    return r;
  }, undefined);
  return (
    <form action={run}>
      <Hidden values={values} />
      <SubmitButton variant={variant} size={size} aria-label={label} title={label}>
        {children}
      </SubmitButton>
    </form>
  );
}

/* ─────────────── Teams ─────────────── */

type Leader = { id: string; name: string };
type TeamDefaults = { id: string; name: string; description: string | null; leaderId: string | null; isActive: boolean };

export function TeamButton({ slug, leaders, team }: { slug: string; leaders: Leader[]; team?: TeamDefaults }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useDialogAction(saveTeamAction, setOpen);
  const fe = state?.fieldErrors;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {team ? (
          <Button variant="ghost" size="sm">
            <Pencil /> Edit team
          </Button>
        ) : (
          <Button>
            <Plus /> New team
          </Button>
        )}
      </DialogTrigger>
      <DialogContent title={team ? `Edit ${team.name}` : "New serving team"}>
        <form action={action} className="flex flex-col gap-4">
          <Hidden values={{ slug, id: team?.id ?? "" }} />
          <FormMessage state={state} />
          <Field label="Team name" error={fe?.name}>
            {(p) => <Input {...p} name="name" required defaultValue={team?.name} placeholder="e.g. Ushers, Choir, Media" />}
          </Field>
          <Field label="About this team" optional>
            {(p) => <Textarea {...p} name="description" rows={2} defaultValue={team?.description ?? ""} />}
          </Field>
          <Field label="Team leader" optional hint="With “View rotas”, the leader can schedule this team and set its positions.">
            {(p) => (
              <Select {...p} name="leaderId" defaultValue={team?.leaderId ?? ""}>
                <option value="">—</option>
                {leaders.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {team && <Checkbox name="archived" defaultChecked={!team.isActive} label="Archive this team" description="Archived teams don't appear on rotas. Nothing is deleted." />}
          <div className="flex justify-end">
            <SubmitButton>{team ? "Save team" : "Add team"}</SubmitButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PositionForm({ slug, teamId }: { slug: string; teamId: string }) {
  const [key, setKey] = useState(0);
  const [state, action] = useActionState(
    withToast(async (s: ActionState, fd: FormData) => {
      const r = await savePositionAction(s, fd);
      if (r?.ok) setKey((k) => k + 1);
      return r;
    }),
    undefined,
  );
  return (
    <form key={key} action={action} className="flex flex-wrap items-end gap-2">
      <Hidden values={{ slug, teamId }} />
      <Field label="New position" className="min-w-40 flex-1" error={state?.fieldErrors?.name}>
        {(p) => <Input {...p} name="name" required placeholder="e.g. Door greeter" />}
      </Field>
      <Field label="People needed" className="w-28" error={state?.fieldErrors?.needed}>
        {(p) => <Input {...p} name="needed" type="number" min={1} max={50} defaultValue={1} />}
      </Field>
      <SubmitButton variant="secondary">Add position</SubmitButton>
      {state?.error && !state.fieldErrors && <p className="w-full text-[13px] text-danger">{state.error}</p>}
    </form>
  );
}

export function DeletePosition({ slug, id, name }: { slug: string; id: string; name: string }) {
  return (
    <InlineAction action={deletePositionAction} values={{ slug, id }} label={`Remove ${name}`}>
      <Trash2 />
    </InlineAction>
  );
}

export function AddMembers({ slug, teamId }: { slug: string; teamId: string }) {
  const [key, setKey] = useState(0);
  const [state, action] = useActionState(
    withToast(async (s: ActionState, fd: FormData) => {
      const r = await addMembersAction(s, fd);
      if (r?.ok) setKey((k) => k + 1);
      return r;
    }),
    undefined,
  );
  return (
    <form key={key} action={action} className="flex flex-col gap-2">
      <Hidden values={{ slug, teamId }} />
      <PersonPicker slug={slug} name="personIds" multiple label="Add people to the team" />
      {state?.error && <p className="text-[13px] text-danger">{state.error}</p>}
      <div>
        <SubmitButton variant="secondary" size="sm">
          Add to team
        </SubmitButton>
      </div>
    </form>
  );
}

export function RemoveMember({ slug, teamId, personId, name }: { slug: string; teamId: string; personId: string; name: string }) {
  return (
    <InlineAction action={removeMemberAction} values={{ slug, teamId, personId }} label={`Take ${name} off the team`}>
      <X />
    </InlineAction>
  );
}

/* ─────────────── The rota ─────────────── */

type Candidate = { id: string; name: string; away: string | null; serving: string | null };

export function AssignForm({ slug, serviceId, date, positionId, positionName, candidates }: { slug: string; serviceId: string; date: string; positionId: string; positionName: string; candidates: Candidate[] }) {
  const [state, action] = useActionState(withToast(assignAction), undefined);
  const free = candidates.filter((c) => !c.away && !c.serving);
  if (!candidates.length) return <p className="text-[13px] text-sand-500">Add people to this team first.</p>;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <Hidden values={{ slug, serviceId, date, positionId }} />
      <Select name="personId" aria-label={`Who for ${positionName}?`} defaultValue="" className="h-8 min-w-44 flex-1 text-[13px]">
        <option value="" disabled>
          {free.length ? "Ask someone…" : "Nobody free"}
        </option>
        {candidates.map((c) => (
          <option key={c.id} value={c.id} disabled={!!c.away || !!c.serving}>
            {c.name}
            {c.away ? ` (away: ${c.away})` : c.serving ? ` (${c.serving.toLowerCase()})` : ""}
          </option>
        ))}
      </Select>
      <SubmitButton variant="secondary" size="sm">
        Ask
      </SubmitButton>
      {state?.error && <p className="w-full text-[13px] text-danger">{state.error}</p>}
    </form>
  );
}

export function Unassign({ slug, id, name }: { slug: string; id: string; name: string }) {
  return (
    <InlineAction action={unassignAction} values={{ slug, id }} label={`Take ${name} off the rota`}>
      <X />
    </InlineAction>
  );
}

/* ─────────────── Order of service ─────────────── */

type Item = { id: string; kind: string; title: string; minutes: number | null; leader: string | null; notes: string | null };

export function PlanItemButton({ slug, serviceId, date, kinds, item }: { slug: string; serviceId: string; date: string; kinds: [string, string][]; item?: Item }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useDialogAction(savePlanItemAction, setOpen);
  const fe = state?.fieldErrors;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {item ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${item.title}`}>
            <Pencil />
          </Button>
        ) : (
          <Button variant="secondary" size="sm">
            <Plus /> Add item
          </Button>
        )}
      </DialogTrigger>
      <DialogContent title={item ? "Edit item" : "Add to the order of service"}>
        <form action={action} className="flex flex-col gap-4">
          <Hidden values={{ slug, serviceId, date, id: item?.id ?? "" }} />
          <FormMessage state={state} />
          <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
            <Field label="Type">
              {(p) => (
                <Select {...p} name="kind" defaultValue={item?.kind ?? "song"}>
                  {kinds.map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Title" error={fe?.title}>
              {(p) => <Input {...p} name="title" required defaultValue={item?.title} placeholder="e.g. Great Is Thy Faithfulness" />}
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
            <Field label="Minutes" optional error={fe?.minutes}>
              {(p) => <Input {...p} name="minutes" type="number" min={0} max={600} defaultValue={item?.minutes ?? ""} />}
            </Field>
            <Field label="Led by" optional>
              {(p) => <Input {...p} name="leader" defaultValue={item?.leader ?? ""} placeholder="e.g. Choir, Pastor Ade" />}
            </Field>
          </div>
          <Field label="Notes" optional hint="Key, Bible passage, cues for the media team…">
            {(p) => <Textarea {...p} name="notes" rows={2} defaultValue={item?.notes ?? ""} />}
          </Field>
          <div className="flex justify-end">
            <SubmitButton>{item ? "Save" : "Add item"}</SubmitButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PlanItemControls({ slug, id, title, first, last }: { slug: string; id: string; title: string; first: boolean; last: boolean }) {
  return (
    <div className="flex items-center print:hidden">
      {!first && (
        <InlineAction action={planItemAction} values={{ slug, id, op: "up" }} label={`Move ${title} up`}>
          <ArrowUp />
        </InlineAction>
      )}
      {!last && (
        <InlineAction action={planItemAction} values={{ slug, id, op: "down" }} label={`Move ${title} down`}>
          <ArrowDown />
        </InlineAction>
      )}
      <InlineAction action={planItemAction} values={{ slug, id, op: "delete" }} label={`Remove ${title}`}>
        <Trash2 />
      </InlineAction>
    </div>
  );
}

export function CopyPlanButton({ slug, serviceId, date }: { slug: string; serviceId: string; date: string }) {
  return (
    <InlineAction action={copyPlanAction} values={{ slug, serviceId, date }} label="Copy the last order of service" variant="ghost" size="sm">
      Copy the last one
    </InlineAction>
  );
}

/* ─────────────── Dates away (profile) ─────────────── */

export function BlockoutForm({ slug, personId, today }: { slug: string; personId: string; today: string }) {
  const [key, setKey] = useState(0);
  const [state, action] = useActionState(
    withToast(async (s: ActionState, fd: FormData) => {
      const r = await addBlockoutAction(s, fd);
      if (r?.ok) setKey((k) => k + 1);
      return r;
    }),
    undefined,
  );
  const fe = state?.fieldErrors;
  return (
    <form key={key} action={action} className="flex flex-wrap items-end gap-2">
      <Hidden values={{ slug, personId }} />
      <Field label="Away from" error={fe?.startsOn}>
        {(p) => <Input {...p} name="startsOn" type="date" min={today} required className="h-9" />}
      </Field>
      <Field label="Until" error={fe?.endsOn}>
        {(p) => <Input {...p} name="endsOn" type="date" min={today} className="h-9" />}
      </Field>
      <Field label="Why" optional className="min-w-32 flex-1">
        {(p) => <Input {...p} name="reason" maxLength={120} className="h-9" placeholder="e.g. Travelling" />}
      </Field>
      <SubmitButton variant="secondary" size="sm">
        Add
      </SubmitButton>
      {state?.error && !fe && <p className="w-full text-[13px] text-danger">{state.error}</p>}
    </form>
  );
}

export function RemoveBlockout({ slug, id, personId }: { slug: string; id: string; personId: string }) {
  return (
    <InlineAction action={removeBlockoutAction} values={{ slug, id, personId }} label="Remove these dates">
      <X />
    </InlineAction>
  );
}
