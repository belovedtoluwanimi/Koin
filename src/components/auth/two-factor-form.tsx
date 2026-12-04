"use client";
import Link from "next/link";
import { useActionState } from "react";
import { verifyTwoFactorAction } from "@/app/(auth)/actions";
import { Field, FormMessage, Input, SubmitButton } from "@/components/ui/form";

export function TwoFactorForm({ next }: { next?: string }) {
  const [state, action] = useActionState(verifyTwoFactorAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={next ?? ""} />
      <FormMessage state={state} />
      <Field label="Code" hint="6 digits from your app, or a backup code like k7m2-9xqp." error={state?.fieldErrors?.code}>
        {(p) => (
          <Input
            {...p}
            name="code"
            inputMode="text"
            autoComplete="one-time-code"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={12}
            required
            autoFocus
            className="text-center font-mono text-xl tracking-[0.3em]"
          />
        )}
      </Field>
      <SubmitButton size="lg" pendingLabel="Checking…">
        Verify and sign in
      </SubmitButton>
      <Link href="/login" className="text-center text-[13px] text-sand-500 hover:text-ink">
        Use a different account
      </Link>
    </form>
  );
}
