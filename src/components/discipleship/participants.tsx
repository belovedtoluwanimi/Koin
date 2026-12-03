"use client";
import { toast, withToast } from "@/components/ui/toast";
import { CalendarPlus, Check, Ellipsis, UserPlus } from "lucide-react";
import Link from "next/link";
import { useActionState, useOptimistic, useTransition } from "react";
import { enrolAction, scheduleSessionAction, toggleStepAction, updateParticipantAction } from "@/app/w/[org]/(shell)/discipleship/actions";
import { PersonPicker } from "@/components/app/person-picker";
import { StatusBadge } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, SubmitButton } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger, Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/overlay";
import { Avatar, Progress } from "@/components/ui/primitives";
import { cn, relative } from "@/lib/utils";

type Step = { id: string; title: string };
type Participant = {
  id: string;
  personId: string;
  firstName: string;
  lastName: string;
  status: string;
  mentorName: string | null;
  completedSteps: string[];
  fallingBehind: boolean;
  lastProgressAt: Date | null;
  startedAt: Date;
};

function Row({ slug, pathwayId, p, steps, canEdit, profile }: { slug: string; pathwayId: string; p: Participant; steps: Step[]; canEdit: boolean; profile: boolean }) {
  const [done, setDone] = useOptimistic(new Set(p.completedSteps), (s: Set<string>, a: { id: string; v: boolean }) => {
    const n = new Set(s);
    if (a.v) n.add(a.id);
    else n.delete(a.id);
    return n;
  });
  const [pending, start] = useTransition();
  const name = `${p.firstName} ${p.lastName}`.trim();
  const pct = steps.length ? (done.size / steps.length) * 100 : 0;
  const setStatus = (status: "active" | "paused" | "withdrawn") =>
    start(async () => {
      const r = await updateParticipantAction(slug, pathwayId, p.id, status);
      if (r?.error) toast(r.error, "error");
      else toast(status === "active" ? `${p.firstName} resumed.` : status === "paused" ? `${p.firstName} paused.` : `${p.firstName} withdrawn from this pathway.`);
    });
  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 items-center gap-3 sm:w-64 sm:shrink-0">
        <Avatar name={name} size="sm" />
        <div className="min-w-0">
          {profile ? (
            <Link href={`/w/${slug}/people/${p.personId}`} className="block truncate text-sm font-medium hover:underline">
              {name}
            </Link>
          ) : (
            <p className="truncate text-sm font-medium">{name}</p>
          )}
          <p className={cn("truncate text-xs", p.fallingBehind ? "text-warning" : "text-sand-500")}>
            {p.fallingBehind ? `No progress since ${relative(p.lastProgressAt ?? p.startedAt)}` : p.mentorName ? `Mentor: ${p.mentorName}` : `Started ${relative(p.startedAt)}`}
          </p>
        </div>
      </div>
      <div className="flex flex-1 items-center gap-3">
        <ol className="flex flex-1 flex-wrap gap-1.5" aria-label={`${name}'s steps`}>
          {steps.map((s, i) => {
            const isDone = done.has(s.id);
            return (
              <li key={s.id}>
                <button
                  type="button"
                  title={s.title}
                  aria-label={`${s.title}: ${isDone ? "completed" : "not completed"}`}
                  aria-pressed={isDone}
                  disabled={!canEdit || pending || p.status === "withdrawn"}
                  onClick={() =>
                    start(async () => {
                      setDone({ id: s.id, v: !isDone });
                      const r = await toggleStepAction(slug, pathwayId, p.id, s.id, !isDone);
                      if (r?.error) toast(r.error, "error");
                      else if (r?.message) toast(r.message);
                    })
                  }
                  className={cn(
                    "grid size-8 place-items-center rounded-md border text-xs font-medium transition-colors tabular",
                    isDone ? "border-emerald-600 bg-emerald-600 text-white" : "border-sand-200 bg-surface text-sand-500",
                    canEdit && !isDone && "hover:border-emerald-400 hover:text-emerald-700",
                  )}
                >
                  {isDone ? <Check className="size-3.5" /> : i + 1}
                </button>
              </li>
            );
          })}
        </ol>
        <div className="hidden w-24 sm:block">
          <Progress value={pct} label={`${name} progress`} />
        </div>
        {p.status !== "active" && <StatusBadge value={p.status} />}
        {canEdit && (
          <Menu>
            <MenuTrigger asChild>
              <Button size="icon-sm" variant="ghost" aria-label={`Actions for ${name}`}>
                <Ellipsis />
              </Button>
            </MenuTrigger>
            <MenuContent>
              {p.status !== "active" && p.status !== "completed" && <MenuItem onSelect={() => setStatus("active")}>Resume</MenuItem>}
              {p.status === "active" && <MenuItem onSelect={() => setStatus("paused")}>Pause</MenuItem>}
              {p.status !== "withdrawn" && p.status !== "completed" && (
                <MenuItem destructive onSelect={() => setStatus("withdrawn")}>
                  Withdraw
                </MenuItem>
              )}
            </MenuContent>
          </Menu>
        )}
      </div>
    </li>
  );
}

export function ParticipantList(props: { slug: string; pathwayId: string; participants: Participant[]; steps: Step[]; canEdit: boolean; profile: boolean }) {
  return (
    <ul className="divide-y divide-sand-100">
      {props.participants.map((p) => (
        <Row key={p.id} p={p} {...props} />
      ))}
    </ul>
  );
}

function EnrolForm({ slug, pathwayId, team }: { slug: string; pathwayId: string; team: { id: string; name: string }[] }) {
  const [state, action] = useActionState(withToast(enrolAction.bind(null, slug, pathwayId)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <PersonPicker slug={slug} name="personId" multiple label="Who's starting this pathway?" />
      <Field label="Mentor" optional>
        {(p) => (
          <Select {...p} name="mentorId" defaultValue="">
            <option value="">No mentor yet</option>
            {team.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <SubmitButton>Enrol</SubmitButton>
    </form>
  );
}

export function EnrolButton(props: { slug: string; pathwayId: string; team: { id: string; name: string }[] }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <UserPlus /> Enrol people
        </Button>
      </DialogTrigger>
      <DialogContent title="Enrol participants">
        <EnrolForm {...props} />
      </DialogContent>
    </Dialog>
  );
}

function SessionForm({ slug, pathwayId, team }: { slug: string; pathwayId: string; team: { id: string; name: string }[] }) {
  const [state, action] = useActionState(withToast(scheduleSessionAction.bind(null, slug, pathwayId)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="Class title">{(p) => <Input {...p} name="title" required placeholder="Week 3: Prayer" />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="When">{(p) => <Input {...p} name="startsAt" type="datetime-local" required />}</Field>
        <Field label="Where" optional>
          {(p) => <Input {...p} name="location" placeholder="Room 2" />}
        </Field>
      </div>
      <Field label="Leader" optional>
        {(p) => (
          <Select {...p} name="leaderId" defaultValue="">
            <option value="">—</option>
            {team.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <SubmitButton>Schedule class</SubmitButton>
    </form>
  );
}

export function ScheduleButton(props: { slug: string; pathwayId: string; team: { id: string; name: string }[] }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <CalendarPlus /> Schedule class
        </Button>
      </DialogTrigger>
      <DialogContent title="Schedule a class" size="sm">
        <SessionForm {...props} />
      </DialogContent>
    </Dialog>
  );
}
