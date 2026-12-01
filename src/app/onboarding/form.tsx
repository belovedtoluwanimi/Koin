"use client";
import { useActionState } from "react";
import { Field, FormMessage, Input, SubmitButton } from "@/components/ui/form";
import { createChurchAction } from "./actions";

export function CreateChurchForm() {
  const [state, action] = useActionState(createChurchAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="Church name" hint="You can change this later.">
        {(p) => <Input {...p} name="name" required autoFocus placeholder="Grace City Church" maxLength={100} />}
      </Field>
      <SubmitButton size="lg" pendingLabel="Creating your workspace…">
        Create workspace
      </SubmitButton>
    </form>
  );
}
