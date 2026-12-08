"use client";
import { useActionState } from "react";
import { startDemoAction } from "@/app/(marketing)/demo/actions";
import { FormMessage, SubmitButton } from "@/components/ui/form";

/** One person to look around the demo church as. */
export function PersonaCard({ persona, name, short, role, sees }: { persona: string; name: string; short: string; role: string; sees: string }) {
  const [state, action] = useActionState(startDemoAction.bind(null, persona), undefined);
  return (
    <li className="flex flex-col rounded-xl border border-sand-200 bg-surface p-6 sm:p-7" data-testid={`persona-${persona}`}>
      <p className="text-[13px] font-semibold tracking-wide text-emerald-700 uppercase">{role}</p>
      <p className="mt-2 font-serif text-2xl text-ink">{name}</p>
      <p className="mt-3 text-[15px] text-sand-600">{sees}</p>
      <form action={action} className="mt-auto flex flex-col gap-3 pt-6">
        <FormMessage state={state} />
        <SubmitButton size="lg" className="w-full" pendingLabel="Opening the demo…">
          Look around as {short}
        </SubmitButton>
      </form>
    </li>
  );
}
