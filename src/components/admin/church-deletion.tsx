"use client";
import { RotateCcw, Trash2 } from "lucide-react";
import { useActionState } from "react";
import { cancelDeletionAction, requestDeletionAction } from "@/app/w/[org]/(shell)/admin/delete/actions";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";

export function DeleteChurchForm({ slug, name, reasons, graceDays }: { slug: string; name: string; reasons: readonly { value: string; label: string }[]; graceDays: number }) {
  const [state, action] = useActionState(requestDeletionAction, undefined);
  const fe = state?.fieldErrors;
  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="slug" value={slug} />
      <Field label="Why are you leaving?" optional hint="It helps us make KOIN better. It doesn't change anything about the deletion.">
        {(p) => (
          <Select {...p} name="reason" defaultValue="">
            <option value="">Choose a reason</option>
            {reasons.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Anything else you'd like to tell us?" optional>
        {(p) => <Textarea {...p} name="feedback" rows={3} maxLength={2000} />}
      </Field>
      <Field label={`Type “${name}” to confirm`} error={fe?.confirmName}>
        {(p) => <Input {...p} name="confirmName" autoComplete="off" spellCheck={false} required />}
      </Field>
      <Field label="Your password" error={fe?.password}>
        {(p) => <Input {...p} name="password" type="password" autoComplete="current-password" required />}
      </Field>
      <Checkbox
        name="understood"
        label={`I understand that ${name} closes now for the whole team, and that after ${graceDays} days everything is permanently erased and can't be recovered.`}
        required
      />
      {fe?.understood && <p className="-mt-3 text-[13px] text-danger">{fe.understood[0]}</p>}
      <FormMessage state={state?.error ? state : undefined} />
      <div>
        <SubmitButton variant="danger" pendingLabel="Scheduling deletion…">
          <Trash2 /> Delete {name}
        </SubmitButton>
      </div>
    </form>
  );
}

export function CancelDeletionButton({ slug }: { slug: string }) {
  const [state, action] = useActionState(cancelDeletionAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="slug" value={slug} />
      <FormMessage state={state?.error ? state : undefined} />
      <SubmitButton size="lg" pendingLabel="Restoring…">
        <RotateCcw /> Cancel deletion and restore the church
      </SubmitButton>
    </form>
  );
}
