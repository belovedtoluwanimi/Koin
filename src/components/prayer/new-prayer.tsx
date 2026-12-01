"use client";
import { withToast } from "@/components/ui/toast";
import { Plus } from "lucide-react";
import { useActionState, useState } from "react";
import { createPrayerAction } from "@/app/w/[org]/(shell)/prayer/actions";
import { PersonPicker } from "@/components/app/person-picker";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { label, PRAYER_CATEGORIES } from "@/lib/constants";

function Form({ slug, canPickPerson }: { slug: string; canPickPerson: boolean }) {
  const [state, action] = useActionState(withToast(createPrayerAction.bind(null, slug)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="Prayer request" error={state?.fieldErrors?.body}>
        {(p) => <Textarea {...p} name="body" rows={4} required />}
      </Field>
      {canPickPerson ? (
        <PersonPicker slug={slug} name="personId" label="For (optional)" />
      ) : (
        <Field label="Name" optional>
          {(p) => <Input {...p} name="submitterName" />}
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Category">
          {(p) => (
            <Select {...p} name="category" defaultValue="general">
              {PRAYER_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {label(c)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Urgency">
          {(p) => (
            <Select {...p} name="urgency" defaultValue="normal">
              <option value="normal">Normal</option>
              <option value="urgent">Urgent</option>
            </Select>
          )}
        </Field>
        <Field label="Who can see it">
          {(p) => (
            <Select {...p} name="visibility" defaultValue="team">
              <option value="private">Private — leaders only</option>
              <option value="team">Prayer team</option>
              <option value="community">Church community</option>
            </Select>
          )}
        </Field>
      </div>
      <Checkbox name="anonymous" label="Share anonymously" description="The prayer team sees the request without a name." />
      <SubmitButton>Add request</SubmitButton>
    </form>
  );
}

export function NewPrayerButton({ slug, canPickPerson }: { slug: string; canPickPerson: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus /> New request
        </Button>
      </DialogTrigger>
      <DialogContent title="New prayer request">
        <Form slug={slug} canPickPerson={canPickPerson} />
      </DialogContent>
    </Dialog>
  );
}
