"use client";
import { Check, Copy, Pencil, Plus, Trash2, UserPlus, Undo2, X } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { addRegistrationsAction, deleteEventAction, registrationStatusAction, saveEventAction } from "@/app/w/[org]/(shell)/events/actions";
import { PersonPicker } from "@/components/app/person-picker";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormMessage, Input, SubmitButton, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { toast, withToast } from "@/components/ui/toast";

export type EventDefaults = Partial<{
  title: string;
  description: string | null;
  startsAt: string;
  endsAt: string;
  location: string | null;
  capacity: number | null;
  isPublic: boolean;
  registrationOpen: boolean;
  price: string;
  waitlist: boolean;
}>;

function EventForm({ slug, id, defaults = {} }: { slug: string; id: string | null; defaults?: EventDefaults }) {
  const [state, action] = useActionState(withToast(saveEventAction.bind(null, slug, id)), undefined);
  const fe = state?.fieldErrors;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="Title" error={fe?.title}>
        {(p) => <Input {...p} name="title" defaultValue={defaults.title} placeholder="Couples' Dinner Night" required />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Starts" error={fe?.startsAt}>
          {(p) => <Input {...p} name="startsAt" type="datetime-local" defaultValue={defaults.startsAt} required />}
        </Field>
        <Field label="Ends" optional error={fe?.endsAt}>
          {(p) => <Input {...p} name="endsAt" type="datetime-local" defaultValue={defaults.endsAt} />}
        </Field>
        <Field label="Location" optional>
          {(p) => <Input {...p} name="location" defaultValue={defaults.location ?? ""} placeholder="Fellowship Hall" />}
        </Field>
        <Field label="Capacity" optional hint="Places, including guests. Leave empty for no limit." error={fe?.capacity}>
          {(p) => <Input {...p} name="capacity" type="number" inputMode="numeric" min={1} defaultValue={defaults.capacity ?? ""} />}
        </Field>
        <Field label="Ticket price (₦)" optional hint="Per place. Paid through your church's Paystack. Leave empty for a free event." error={fe?.price}>
          {(p) => <Input {...p} name="price" inputMode="decimal" defaultValue={defaults.price ?? ""} placeholder="Free" />}
        </Field>
      </div>
      <Field label="Description" optional>
        {(p) => <Textarea {...p} name="description" rows={3} defaultValue={defaults.description ?? ""} />}
      </Field>
      <div className="flex flex-col gap-1 rounded-lg border border-sand-200 bg-sand-50 p-3">
        <Checkbox name="isPublic" defaultChecked={defaults.isPublic ?? true} label="Show on the church's public page" description="Anyone with the link can see it and register." />
        <Checkbox name="registrationOpen" defaultChecked={defaults.registrationOpen ?? true} label="Registration is open" />
        <Checkbox name="waitlist" defaultChecked={defaults.waitlist ?? false} label="Keep a waiting list when it's full" description="People can join the list, and move up in order when places free up. We message them when they get a place." />
      </div>
      <SubmitButton>{id ? "Save event" : "Create event"}</SubmitButton>
    </form>
  );
}

export function NewEventButton({ slug }: { slug: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <Plus /> New event
        </Button>
      </DialogTrigger>
      <DialogContent title="Create an event" description="Times are in your church's time zone." size="lg">
        <EventForm slug={slug} id={null} />
      </DialogContent>
    </Dialog>
  );
}

export function EditEventButton({ slug, id, defaults }: { slug: string; id: string; defaults: EventDefaults }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <Pencil /> Edit
        </Button>
      </DialogTrigger>
      <DialogContent title="Edit event" size="lg">
        <EventForm slug={slug} id={id} defaults={defaults} />
      </DialogContent>
    </Dialog>
  );
}

export function DeleteEventButton({ slug, id, title }: { slug: string; id: string; title: string }) {
  const [pending, start] = useTransition();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Delete event">
          <Trash2 />
        </Button>
      </DialogTrigger>
      <DialogContent title="Delete this event?" description={`"${title}" and its registrations will be removed from KOIN.`} size="sm">
        <Button
          variant="danger"
          className="w-full"
          loading={pending}
          onClick={() =>
            start(async () => {
              const r = await deleteEventAction(slug, id);
              if (r?.error) toast(r.error, "error");
            })
          }
        >
          Delete event
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function AddRegistrationForm({ slug, id }: { slug: string; id: string }) {
  const [state, action] = useActionState(withToast(addRegistrationsAction.bind(null, slug, id)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <PersonPicker slug={slug} name="personId" multiple label="Who's coming?" />
      <Field label="Guests each" optional error={state?.fieldErrors?.guests}>
        {(p) => <Input {...p} name="guests" type="number" inputMode="numeric" min={0} max={20} defaultValue={0} />}
      </Field>
      <SubmitButton>Register</SubmitButton>
    </form>
  );
}

export function AddRegistrationButton({ slug, id, disabled }: { slug: string; id: string; disabled?: boolean }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary" disabled={disabled}>
          <UserPlus /> Register someone
        </Button>
      </DialogTrigger>
      <DialogContent title="Register people" size="sm">
        <AddRegistrationForm slug={slug} id={id} />
      </DialogContent>
    </Dialog>
  );
}

export function RegistrationActions({ slug, eventId, registrationId, status, name }: { slug: string; eventId: string; registrationId: string; status: string; name: string }) {
  const [pending, start] = useTransition();
  const set = (s: "registered" | "attended" | "cancelled") =>
    start(async () => {
      const r = await registrationStatusAction(slug, eventId, registrationId, s);
      if (r?.error) toast(r.error, "error");
      else if (r?.message) toast(r.message);
    });
  if (status === "cancelled") {
    return (
      <Button size="sm" variant="ghost" loading={pending} onClick={() => set("registered")} aria-label={`Restore ${name}'s registration`}>
        <Undo2 /> Restore
      </Button>
    );
  }
  if (status === "waitlisted" || status === "pending_payment") {
    return (
      <span className="flex items-center gap-1">
        <Button size="sm" variant="subtle" loading={pending} onClick={() => set("registered")} aria-label={`Confirm ${name}'s place`}>
          <Check /> {status === "waitlisted" ? "Give a place" : "Mark as paid"}
        </Button>
        <Button size="icon-sm" variant="ghost" loading={pending} onClick={() => set("cancelled")} aria-label={`Cancel ${name}'s registration`}>
          <X />
        </Button>
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1">
      {status === "attended" ? (
        <Button size="sm" variant="ghost" loading={pending} onClick={() => set("registered")} aria-label={`Undo check-in for ${name}`}>
          <Undo2 /> Undo
        </Button>
      ) : (
        <Button size="sm" variant="subtle" loading={pending} onClick={() => set("attended")} aria-label={`Check in ${name}`}>
          <Check /> Check in
        </Button>
      )}
      <Button size="icon-sm" variant="ghost" loading={pending} onClick={() => set("cancelled")} aria-label={`Cancel ${name}'s registration`}>
        <X />
      </Button>
    </span>
  );
}

export function CopyLinkButton({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="secondary"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          toast("Couldn't copy — select the link instead.", "error");
        }
      }}
    >
      {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy link"}
    </Button>
  );
}
