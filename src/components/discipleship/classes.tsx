"use client";
import { CalendarPlus, Check, ListChecks, Pencil, Trash2 } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import {
  completeStepForPresentAction,
  deleteClassAction,
  scheduleClassAction,
  setClassPresenceAction,
  updateClassAction,
} from "@/app/w/[org]/(shell)/discipleship/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, SubmitButton } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { Avatar } from "@/components/ui/primitives";
import { toast, withToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type Option = { id: string; name: string };
type ClassValues = { title: string; startsAt: string; location: string | null; leaderId: string | null; stepId: string | null };

function ClassForm({
  action,
  team,
  steps,
  values,
  submit,
  onDone,
}: {
  action: (state: Parameters<typeof scheduleClassAction>[2], fd: FormData) => ReturnType<typeof scheduleClassAction>;
  team: Option[];
  steps: { id: string; title: string }[];
  values?: ClassValues;
  submit: string;
  onDone: () => void;
}) {
  const [state, formAction] = useActionState(async (prev: Parameters<typeof scheduleClassAction>[2], fd: FormData) => {
    const r = await withToast(action)(prev, fd);
    if (r?.ok) onDone();
    return r;
  }, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <FormMessage state={state?.error ? state : undefined} />
      <Field label="Class title" error={state?.fieldErrors?.title}>
        {(p) => <Input {...p} name="title" required defaultValue={values?.title} placeholder="Week 3: Prayer" maxLength={120} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="When" error={state?.fieldErrors?.startsAt}>
          {(p) => <Input {...p} name="startsAt" type="datetime-local" required defaultValue={values?.startsAt} />}
        </Field>
        <Field label="Where" optional>
          {(p) => <Input {...p} name="location" defaultValue={values?.location ?? ""} placeholder="Room 2" maxLength={120} />}
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Leader" optional hint="Gets a reminder the day before.">
          {(p) => (
            <Select {...p} name="leaderId" defaultValue={values?.leaderId ?? ""}>
              <option value="">—</option>
              {team.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Covers step" optional hint="Lets you record it for everyone who came.">
          {(p) => (
            <Select {...p} name="stepId" defaultValue={values?.stepId ?? ""}>
              <option value="">—</option>
              {steps.map((s, i) => (
                <option key={s.id} value={s.id}>
                  {i + 1}. {s.title}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <SubmitButton>{submit}</SubmitButton>
    </form>
  );
}

export function ScheduleClassButton({ slug, pathwayId, team, steps }: { slug: string; pathwayId: string; team: Option[]; steps: { id: string; title: string }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <CalendarPlus /> Schedule class
        </Button>
      </DialogTrigger>
      <DialogContent title="Schedule a class">
        <ClassForm action={scheduleClassAction.bind(null, slug, pathwayId)} team={team} steps={steps} submit="Schedule class" onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

export function EditClassButton(props: { slug: string; pathwayId: string; sessionId: string; team: Option[]; steps: { id: string; title: string }[]; values: ClassValues }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <Pencil /> Edit
        </Button>
      </DialogTrigger>
      <DialogContent title="Edit class">
        <ClassForm
          action={updateClassAction.bind(null, props.slug, props.pathwayId, props.sessionId)}
          team={props.team}
          steps={props.steps}
          values={props.values}
          submit="Save class"
          onDone={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

export function DeleteClassButton({ slug, pathwayId, sessionId, title, present }: { slug: string; pathwayId: string; sessionId: string; title: string; present: number }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="danger">
          <Trash2 /> Delete
        </Button>
      </DialogTrigger>
      <DialogContent title={`Delete “${title}”?`} size="sm">
        <p className="text-sm text-sand-600">
          {present > 0
            ? `The attendance of ${present} ${present === 1 ? "person" : "people"} at this class will be removed too. Steps already recorded stay.`
            : "This removes the class from the pathway."}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={pending}
            onClick={() =>
              start(async () => {
                const r = await deleteClassAction(slug, pathwayId, sessionId);
                if (r?.error) toast(r.error, "error");
              })
            }
          >
            Delete class
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type RosterRow = { personId: string; name: string; present: boolean; stepDone: boolean; withdrawn: boolean };

/** Tap-to-mark for a class. Each tap saves in the background and rolls back with a message if it fails. */
export function ClassRoll({
  slug,
  pathwayId,
  sessionId,
  roster,
  canEdit,
  step,
}: {
  slug: string;
  pathwayId: string;
  sessionId: string;
  roster: RosterRow[];
  canEdit: boolean;
  step: { title: string } | null;
}) {
  const [present, setPresent] = useState(() => new Set(roster.filter((r) => r.present).map((r) => r.personId)));
  const [, start] = useTransition();
  const [stepping, startStep] = useTransition();
  const toggle = (r: RosterRow) => {
    const on = !present.has(r.personId);
    setPresent((s) => {
      const n = new Set(s);
      if (on) n.add(r.personId);
      else n.delete(r.personId);
      return n;
    });
    start(async () => {
      const res = await setClassPresenceAction(slug, sessionId, r.personId, on);
      if (res?.error) {
        toast(res.error, "error");
        setPresent((s) => {
          const n = new Set(s);
          if (on) n.delete(r.personId);
          else n.add(r.personId);
          return n;
        });
      }
    });
  };
  const needStep = step ? roster.filter((r) => present.has(r.personId) && !r.stepDone && !r.withdrawn).length : 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-sand-600" aria-live="polite">
          <span className="font-semibold text-ink tabular">{present.size}</span> of {roster.length} present
        </p>
        {step && canEdit && (
          <Button
            size="sm"
            variant="subtle"
            loading={stepping}
            disabled={needStep === 0}
            onClick={() =>
              startStep(async () => {
                const r = await completeStepForPresentAction(slug, pathwayId, sessionId);
                toast(r?.error ?? r?.message ?? "Done.", r?.error ? "error" : "success");
              })
            }
          >
            <ListChecks /> Record “{step.title}” for {needStep || "everyone"} present
          </Button>
        )}
      </div>
      {roster.length === 0 ? (
        <p className="text-sm text-sand-500">No one is on this pathway yet. Enrol people from the pathway page.</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {roster.map((r) => {
            const on = present.has(r.personId);
            return (
              <li key={r.personId}>
                <button
                  type="button"
                  disabled={!canEdit}
                  aria-pressed={on}
                  aria-label={`${r.name}: ${on ? "present" : "not marked"}`}
                  onClick={() => toggle(r)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors disabled:cursor-default",
                    on ? "border-emerald-300 bg-emerald-50" : "border-sand-200 bg-surface hover:border-sand-300",
                  )}
                >
                  <Avatar name={r.name} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{r.name}</span>
                    {(r.withdrawn || (step && r.stepDone)) && (
                      <span className="block text-[12px] text-sand-500">{r.withdrawn ? "Withdrawn" : `Has “${step!.title}”`}</span>
                    )}
                  </span>
                  <span className={cn("grid size-6 place-items-center rounded-full border", on ? "border-emerald-600 bg-emerald-600 text-white" : "border-sand-300 text-transparent")}>
                    <Check className="size-3.5" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
