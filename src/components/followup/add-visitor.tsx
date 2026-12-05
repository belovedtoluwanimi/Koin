"use client";
import { UserPlus } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import { addVisitorAction } from "@/app/w/[org]/(shell)/follow-up/actions";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";

function Form({ slug, team, canAssign, onDone }: { slug: string; team: { id: string; name: string }[]; canAssign: boolean; onDone: () => void }) {
  const [state, action] = useActionState(addVisitorAction.bind(null, slug), undefined);
  const data = state?.data as { personId: string } | undefined;
  if (state?.ok && data) {
    return (
      <div className="flex flex-col gap-4">
        <FormMessage state={state} />
        <div className="flex gap-2">
          <Button asChild>
            <Link href={`/w/${slug}/people/${data.personId}`} onClick={onDone}>
              Open their profile
            </Link>
          </Button>
          <Button variant="secondary" onClick={onDone}>
            Done
          </Button>
        </div>
      </div>
    );
  }
  const fe = state?.fieldErrors;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" error={fe?.firstName}>
          {(p) => <Input {...p} name="firstName" required autoFocus />}
        </Field>
        <Field label="Last name">{(p) => <Input {...p} name="lastName" />}</Field>
        <Field label="Phone" optional error={fe?.phone} hint="Local numbers are fine">
          {(p) => <Input {...p} name="phone" type="tel" inputMode="tel" />}
        </Field>
        <Field label="Email" optional error={fe?.email}>
          {(p) => <Input {...p} name="email" type="email" />}
        </Field>
        <Field label="Visit date">{(p) => <Input {...p} name="visitDate" type="date" defaultValue={new Date().toISOString().slice(0, 10)} />}</Field>
        <Field label="Came through">
          {(p) => (
            <Select {...p} name="source" defaultValue="manual">
              <option value="manual">Met in person</option>
              <option value="event">An event</option>
              <option value="website">Website</option>
              <option value="whatsapp">WhatsApp</option>
            </Select>
          )}
        </Field>
      </div>
      <Field label="How did they hear about us?" optional>
        {(p) => <Input {...p} name="howHeard" placeholder="A friend invited them" />}
      </Field>
      {canAssign && (
        <Field label="Who will follow up?" hint="Leave blank and KOIN assigns the follow-up team member with the fewest people.">
          {(p) => (
            <Select {...p} name="assignedToId" defaultValue="">
              <option value="">Assign automatically</option>
              {team.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <Field label="Notes" optional>
        {(p) => <Textarea {...p} name="notes" rows={2} />}
      </Field>
      <div className="flex flex-col gap-1">
        <Checkbox name="wantsContact" defaultChecked label="They'd like someone to contact them" />
        <Checkbox name="wantsGroup" label="Interested in joining a group" />
        <Checkbox name="whatsappOptIn" defaultChecked label="Happy to receive WhatsApp messages" />
      </div>
      <SubmitButton pendingLabel="Adding…">Add visitor</SubmitButton>
    </form>
  );
}

export function AddVisitorButton(props: { slug: string; team: { id: string; name: string }[]; canAssign: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus /> Add visitor
        </Button>
      </DialogTrigger>
      <DialogContent title="Welcome a new visitor" description="Their follow-up journey starts as soon as you save." size="lg">
        <Form {...props} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
