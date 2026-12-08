"use client";
import {
  CalendarPlus,
  Check,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Undo2,
  UserRound,
  Video,
  X,
} from "lucide-react";
import { useState, useTransition } from "react";
import {
  appointmentStatusAction,
  bookAppointmentAction,
  updateAppointmentAction,
} from "@/app/w/[org]/(shell)/care/actions";
import { useDialogAction } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import {
  Field,
  FormMessage,
  Input,
  Select,
  SubmitButton,
  type ActionState,
} from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { Badge, type Tone } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type Option = { id: string; name: string };
export type AppointmentValues = {
  startsAt: string;
  durationMinutes: number;
  mode: string;
  location: string | null;
  counsellorId: string | null;
};
export type AppointmentRow = {
  id: string;
  /** Formatted in the church's time zone, e.g. "Tue 14 Jan, 16:00–17:00". */
  when: string;
  mode: string;
  location: string | null;
  counsellorName: string | null;
  status: string;
  /** It has started (or finished): ready to record what happened. */
  past: boolean;
  values: AppointmentValues;
  /** A wa.me link with a reminder for the person, if they have a phone number. */
  remindHref: string | null;
};

const MODES = [
  { key: "in_person", label: "In person", icon: MapPin },
  { key: "phone", label: "Phone call", icon: Phone },
  { key: "video", label: "Video call", icon: Video },
];
const LENGTHS = [30, 45, 60, 90, 120];
const STATUS: Record<string, { label: string; tone: Tone }> = {
  scheduled: { label: "Booked", tone: "info" },
  done: { label: "Done", tone: "emerald" },
  missed: { label: "Missed", tone: "warning" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

function AppointmentForm({
  action,
  team,
  values,
  submit,
  onOpenChange,
}: {
  action: (s: ActionState, fd: FormData) => Promise<ActionState>;
  team: Option[];
  values: AppointmentValues;
  submit: string;
  onOpenChange: (o: boolean) => void;
}) {
  const [state, formAction] = useDialogAction(action, onOpenChange);
  const [mode, setMode] = useState(values.mode);
  const fe = state?.fieldErrors;
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <FormMessage state={state?.error ? state : undefined} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="When" error={fe?.startsAt}>
          {(p) => (
            <Input
              {...p}
              name="startsAt"
              type="datetime-local"
              required
              defaultValue={values.startsAt}
            />
          )}
        </Field>
        <Field label="How long" error={fe?.durationMinutes}>
          {(p) => (
            <Select
              {...p}
              name="durationMinutes"
              defaultValue={String(values.durationMinutes)}
            >
              {[...new Set([...LENGTHS, values.durationMinutes])]
                .sort((a, b) => a - b)
                .map((m) => (
                  <option key={m} value={m}>
                    {m < 60
                      ? `${m} minutes`
                      : m === 60
                        ? "1 hour"
                        : `${m / 60} hours`}
                  </option>
                ))}
            </Select>
          )}
        </Field>
        <Field label="Meeting type">
          {(p) => (
            <Select
              {...p}
              name="mode"
              value={mode}
              onChange={(e) => setMode(e.target.value)}
            >
              {MODES.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field
          label="Counsellor"
          error={fe?.counsellorId}
          hint="Only people who can see care are listed."
        >
          {(p) => (
            <Select
              {...p}
              name="counsellorId"
              required
              defaultValue={values.counsellorId ?? ""}
            >
              <option value="" disabled>
                Choose…
              </option>
              {team.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Field
        label={
          mode === "video"
            ? "Video link"
            : mode === "phone"
              ? "Number to call"
              : "Where"
        }
        optional
      >
        {(p) => (
          <Input
            {...p}
            name="location"
            maxLength={300}
            defaultValue={values.location ?? ""}
            placeholder={
              mode === "video"
                ? "https://meet.google.com/…"
                : mode === "phone"
                  ? "Leave blank to use their number"
                  : "Pastor's office"
            }
          />
        )}
      </Field>
      <p className="text-[12px] text-sand-500">
        The counsellor and the case&apos;s carer are reminded the day before.
        Only the care team can see appointments.
      </p>
      <SubmitButton>{submit}</SubmitButton>
    </form>
  );
}

export function BookAppointmentButton({
  slug,
  caseId,
  team,
  defaults,
}: {
  slug: string;
  caseId: string;
  team: Option[];
  defaults: AppointmentValues;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm">
          <CalendarPlus /> Book appointment
        </Button>
      </DialogTrigger>
      <DialogContent title="Book a care appointment">
        <AppointmentForm
          action={bookAppointmentAction.bind(null, slug, caseId)}
          team={team}
          values={defaults}
          submit="Book appointment"
          onOpenChange={setOpen}
        />
      </DialogContent>
    </Dialog>
  );
}

function EditAppointmentButton({
  slug,
  caseId,
  a,
  team,
}: {
  slug: string;
  caseId: string;
  a: AppointmentRow;
  team: Option[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Change the appointment on ${a.when}`}
        >
          <Pencil /> Change
        </Button>
      </DialogTrigger>
      <DialogContent title="Change appointment">
        <AppointmentForm
          action={updateAppointmentAction.bind(null, slug, caseId, a.id)}
          team={team}
          values={a.values}
          submit="Save appointment"
          onOpenChange={setOpen}
        />
      </DialogContent>
    </Dialog>
  );
}

/** One appointment, with what can be done to it now. */
export function AppointmentItem({
  slug,
  caseId,
  a,
  team,
  canEdit,
}: {
  slug: string;
  caseId: string;
  a: AppointmentRow;
  team: Option[];
  canEdit: boolean;
}) {
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const set = (status: "done" | "missed" | "cancelled" | "scheduled") => {
    setBusy(status);
    start(async () => {
      const r = await appointmentStatusAction(slug, caseId, a.id, status);
      toast(r?.error ?? r?.message ?? "Saved.", r?.error ? "error" : "success");
      setBusy(null);
    });
  };
  const mode = MODES.find((m) => m.key === a.mode) ?? MODES[0]!;
  const Icon = mode.icon;
  const st = STATUS[a.status] ?? STATUS.scheduled!;
  const needsOutcome = a.status === "scheduled" && a.past;
  return (
    <li
      id={`appointment-${a.id}`}
      className={cn(
        "scroll-mt-24 rounded-lg border p-3.5",
        needsOutcome
          ? "border-warning/40 bg-warning-soft/40"
          : "border-sand-200",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p
            className={cn(
              "text-sm font-medium text-ink",
              a.status === "cancelled" && "line-through decoration-sand-400",
            )}
          >
            {a.when}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-sand-600">
            <span className="inline-flex items-center gap-1">
              <Icon className="size-3.5" /> {mode.label}
              {a.location && `: ${a.location}`}
            </span>
            <span className="inline-flex items-center gap-1">
              <UserRound className="size-3.5" />{" "}
              {a.counsellorName ?? "No counsellor"}
            </span>
          </p>
        </div>
        <Badge tone={needsOutcome ? "warning" : st.tone}>
          {needsOutcome ? "How did it go?" : st.label}
        </Badge>
      </div>
      {canEdit && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {needsOutcome ? (
            <>
              <Button
                size="sm"
                variant="subtle"
                loading={busy === "done"}
                disabled={pending}
                onClick={() => set("done")}
              >
                <Check /> It happened
              </Button>
              <Button
                size="sm"
                variant="ghost"
                loading={busy === "missed"}
                disabled={pending}
                onClick={() => set("missed")}
              >
                They didn&apos;t come
              </Button>
            </>
          ) : a.status === "scheduled" ? (
            <>
              <EditAppointmentButton
                slug={slug}
                caseId={caseId}
                a={a}
                team={team}
              />
              {a.remindHref && (
                <Button size="sm" variant="ghost" asChild>
                  <a
                    href={a.remindHref}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle /> Remind them
                  </a>
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                loading={busy === "cancelled"}
                disabled={pending}
                onClick={() => set("cancelled")}
              >
                <X /> Cancel
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              loading={busy === "scheduled"}
              disabled={pending}
              onClick={() => set("scheduled")}
            >
              <Undo2 /> Undo
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
