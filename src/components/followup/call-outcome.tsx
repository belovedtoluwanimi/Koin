"use client";
import { useActionState } from "react";
import { completeTaskAction } from "@/app/w/[org]/(shell)/follow-up/actions";
import { FormMessage, SubmitButton } from "@/components/ui/form";
import { withToast } from "@/components/ui/toast";
import { OutcomeFields } from "./outcome-fields";

/** Records what happened on the call list. Keyed by task, so it starts fresh for the next person. */
export function CallOutcomeForm({ slug, taskId, personName }: { slug: string; taskId: string; personName: string }) {
  const [state, action] = useActionState(withToast(completeTaskAction.bind(null, slug, taskId)), undefined);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label={`Record the call with ${personName}`}>
      <FormMessage state={state} />
      <OutcomeFields personName={personName} compact />
      <SubmitButton pendingLabel="Saving…">Save and next</SubmitButton>
    </form>
  );
}
