"use client";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { erasePersonAction } from "@/app/w/[org]/(shell)/people/actions";
import { useDialogAction } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, SubmitButton } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";

/** Owner only, for an archived person: erase them and everything linked to them, for good. */
export function ErasePersonButton({ slug, id, name }: { slug: string; id: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useDialogAction(erasePersonAction.bind(null, slug, id), setOpen);
  const fe = state?.fieldErrors;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" aria-label={`Permanently erase ${name}`}>
          <Trash2 /> Erase
        </Button>
      </DialogTrigger>
      <DialogContent title={`Permanently erase ${name}?`} size="sm">
        <form action={action} className="flex flex-col gap-4 text-left">
          <p className="text-sm leading-relaxed text-sand-700">
            This deletes {name} and everything linked to them: follow-ups, care cases and notes, prayer requests, messages, attendance, groups, serving, events, their household
            place, member app account, discipleship and photo. The audit log keeps its entries without their name. It can&apos;t be undone.
          </p>
          <Field label={`Type “${name}” to confirm`} error={fe?.confirmName}>
            {(p) => <Input {...p} name="confirmName" autoComplete="off" spellCheck={false} required />}
          </Field>
          <Field label="Your password" error={fe?.password}>
            {(p) => <Input {...p} name="password" type="password" autoComplete="current-password" required />}
          </Field>
          <FormMessage state={state?.error ? state : undefined} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton variant="danger" pendingLabel="Erasing…">
              Erase for good
            </SubmitButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
