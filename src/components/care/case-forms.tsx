"use client";
import { withToast } from "@/components/ui/toast";
import { ArrowUpRight, CircleCheck, Lock, RotateCcw, UserRoundPen } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import {
  addNoteAction,
  assignCaseAction,
  createCaseAction,
  escalateCaseAction,
  reopenCaseAction,
  resolveCaseAction,
  updateCaseAction,
} from "@/app/w/[org]/(shell)/care/actions";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { PersonPicker } from "@/components/app/person-picker";
import { CARE_CATEGORIES, CARE_PRIORITIES, label } from "@/lib/constants";
import { dateToZonedInput } from "@/lib/utils";
import { useWorkspace } from "@/components/shell/workspace-context";

type Team = { id: string; name: string }[];

export function NewCaseForm({
  slug,
  person,
  team,
  canAssign,
  canPrivate,
}: {
  slug: string;
  person: { id: string; name: string; detail: string } | null;
  team: Team;
  canAssign: boolean;
  canPrivate: boolean;
}) {
  const [state, action] = useActionState(createCaseAction.bind(null, slug), undefined);
  const fe = state?.fieldErrors;
  return (
    <form action={action} className="flex flex-col gap-5">
      <FormMessage state={state} />
      <PersonPicker slug={slug} name="personId" initial={person} label="Who is this for?" />
      {fe?.personId && <p className="-mt-3 text-[13px] text-danger">Choose the person this case is for.</p>}
      <Field label="What's going on?" hint="A short, respectful summary. Details belong in a private note." error={fe?.title}>
        {(p) => <Input {...p} name="title" required placeholder="e.g. Bereavement support" maxLength={140} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category">
          {(p) => (
            <Select {...p} name="category" defaultValue="family">
              {CARE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {label(c)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Priority">
          {(p) => (
            <Select {...p} name="priority" defaultValue="normal">
              {CARE_PRIORITIES.map((c) => (
                <option key={c} value={c}>
                  {label(c)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Next action" optional>
          {(p) => <Input {...p} name="nextAction" placeholder="Call to check in" />}
        </Field>
        <Field label="By when" optional>
          {(p) => <Input {...p} type="datetime-local" name="nextActionAt" />}
        </Field>
      </div>
      {canAssign && (
        <Field label="Assign to" optional>
          {(p) => (
            <Select {...p} name="assignedToId" defaultValue="">
              <option value="">Leave unassigned for now</option>
              {team.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <Field label="First note" optional>
        {(p) => <Textarea {...p} name="note" rows={4} />}
      </Field>
      {canPrivate ? (
        <Checkbox name="notePrivate" defaultChecked label="Keep this note private" description="Only people with private pastoral note access will ever see it." />
      ) : (
        <p className="text-[13px] text-sand-500">This note will be visible to everyone who can see this case.</p>
      )}
      <div>
        <SubmitButton pendingLabel="Opening…">Open care case</SubmitButton>
      </div>
    </form>
  );
}

export function NoteForm({ slug, caseId, canPrivate }: { slug: string; caseId: string; canPrivate: boolean }) {
  const [state, action] = useActionState(withToast(addNoteAction.bind(null, slug, caseId)), undefined);
  return (
    <form action={action} className="flex flex-col gap-3">
      <FormMessage state={state?.error ? state : undefined} />
      <Textarea name="body" rows={3} required placeholder="Add an update…" aria-label="Note" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        {canPrivate ? (
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-sand-700">
            <input type="checkbox" name="isPrivate" className="size-4 accent-emerald-600" />
            <Lock className="size-3.5" /> Private pastoral note
          </label>
        ) : (
          <span className="text-[13px] text-sand-500">Visible to everyone on this case</span>
        )}
        <SubmitButton size="sm">Add note</SubmitButton>
      </div>
    </form>
  );
}

export function UpdateCaseForm({
  slug,
  caseId,
  status,
  priority,
  nextAction,
  nextActionAt,
}: {
  slug: string;
  caseId: string;
  status: string;
  priority: string;
  nextAction: string | null;
  nextActionAt: Date | null;
}) {
  const [state, action] = useActionState(withToast(updateCaseAction.bind(null, slug, caseId)), undefined);
  const { timezone } = useWorkspace();
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Status">
          {(p) => (
            <Select {...p} name="status" defaultValue={status === "resolved" ? "in_progress" : status}>
              {["open", "assigned", "in_progress", "waiting", "reopened"].map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Priority">
          {(p) => (
            <Select {...p} name="priority" defaultValue={priority}>
              {CARE_PRIORITIES.map((c) => (
                <option key={c} value={c}>
                  {label(c)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Next action">{(p) => <Input {...p} name="nextAction" defaultValue={nextAction ?? ""} />}</Field>
        <Field label="By when">{(p) => <Input {...p} type="datetime-local" name="nextActionAt" defaultValue={dateToZonedInput(nextActionAt, timezone)} />}</Field>
      </div>
      <div>
        <SubmitButton variant="secondary">Save</SubmitButton>
      </div>
    </form>
  );
}

function AssignForm({ slug, caseId, team, current, mode }: { slug: string; caseId: string; team: Team; current: string | null; mode: "assign" | "escalate" }) {
  const [state, action] = useActionState(withToast((mode === "assign" ? assignCaseAction : escalateCaseAction).bind(null, slug, caseId)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label={mode === "assign" ? "Assign to" : "Escalate to"}>
        {(p) => (
          <Select {...p} name="userId" defaultValue={mode === "assign" ? (current ?? "") : ""} required>
            <option value="" disabled>
              Choose a team member
            </option>
            {team.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {mode === "escalate" && (
        <Field label="Why?" hint="Saved as a private note.">
          {(p) => <Textarea {...p} name="reason" rows={3} required />}
        </Field>
      )}
      <SubmitButton>{mode === "assign" ? "Assign" : "Escalate"}</SubmitButton>
    </form>
  );
}

function ResolveForm({ slug, caseId }: { slug: string; caseId: string }) {
  const [state, action] = useActionState(withToast(resolveCaseAction.bind(null, slug, caseId)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="How was this resolved?" optional>
        {(p) => <Textarea {...p} name="summary" rows={3} />}
      </Field>
      <SubmitButton>Resolve case</SubmitButton>
    </form>
  );
}

export function CaseActions({
  slug,
  caseId,
  resolved,
  team,
  current,
  canAssign,
  canEdit,
}: {
  slug: string;
  caseId: string;
  resolved: boolean;
  team: Team;
  current: string | null;
  canAssign: boolean;
  canEdit: boolean;
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  if (resolved) {
    return canEdit ? (
      <div className="flex items-center gap-2">
        <Button variant="secondary" disabled={pending} onClick={() => start(async () => setMsg((await reopenCaseAction(slug, caseId))?.error ?? null))}>
          <RotateCcw /> Reopen
        </Button>
        {msg && <span className="text-sm text-danger">{msg}</span>}
      </div>
    ) : null;
  }
  return (
    <div className="flex flex-wrap gap-2">
      {canAssign && (
        <>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="secondary">
                <UserRoundPen /> Assign
              </Button>
            </DialogTrigger>
            <DialogContent title="Assign care case" size="sm">
              <AssignForm slug={slug} caseId={caseId} team={team} current={current} mode="assign" />
            </DialogContent>
          </Dialog>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="secondary">
                <ArrowUpRight /> Escalate
              </Button>
            </DialogTrigger>
            <DialogContent title="Escalate care case" description="They'll be notified and the case will be marked high priority." size="sm">
              <AssignForm slug={slug} caseId={caseId} team={team} current={current} mode="escalate" />
            </DialogContent>
          </Dialog>
        </>
      )}
      {canEdit && (
        <Dialog>
          <DialogTrigger asChild>
            <Button>
              <CircleCheck /> Resolve
            </Button>
          </DialogTrigger>
          <DialogContent title="Resolve care case" size="sm">
            <ResolveForm slug={slug} caseId={caseId} />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
