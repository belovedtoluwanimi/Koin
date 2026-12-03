"use client";
import { Plus } from "lucide-react";
import { useActionState, useState } from "react";
import { localInputValue } from "@/lib/utils";
import { useWorkspace } from "@/components/shell/workspace-context";
import { createTaskAction } from "@/app/w/[org]/(shell)/follow-up/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, SubmitButton } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { CONTACT_METHODS, label } from "@/lib/constants";

function Form({ slug, personId, team, canAssign, me }: { slug: string; personId: string; team: { id: string; name: string }[]; canAssign: boolean; me: string }) {
  const [state, action] = useActionState(createTaskAction.bind(null, slug, personId), undefined);
  const { timezone } = useWorkspace();
  const [due] = useState(() => localInputValue(48, timezone));
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="What needs to happen?">{(p) => <Input {...p} name="title" required defaultValue="Check in" />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="How">
          {(p) => (
            <Select {...p} name="method" defaultValue="whatsapp">
              {CONTACT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {label(m)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Due">{(p) => <Input {...p} type="datetime-local" name="dueAt" defaultValue={due} required />}</Field>
      </div>
      {canAssign && (
        <Field label="Assign to">
          {(p) => (
            <Select {...p} name="assignedToId" defaultValue={me}>
              {team.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <SubmitButton>Create task</SubmitButton>
    </form>
  );
}

export function AddTaskButton(props: { slug: string; personId: string; team: { id: string; name: string }[]; canAssign: boolean; me: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="secondary">
          <Plus /> Task
        </Button>
      </DialogTrigger>
      <DialogContent title="New follow-up task" size="sm">
        <Form {...props} />
      </DialogContent>
    </Dialog>
  );
}
