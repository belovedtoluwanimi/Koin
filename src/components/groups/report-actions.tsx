"use client";
import { BellRing } from "lucide-react";
import { useActionState } from "react";
import { nudgeLeaderAction } from "@/app/w/[org]/(shell)/groups/actions";
import { SubmitButton } from "@/components/ui/form";
import { withToast } from "@/components/ui/toast";

export function NudgeButton({ slug, groupId, groupName }: { slug: string; groupId: string; groupName: string }) {
  const [state, action] = useActionState(withToast(nudgeLeaderAction.bind(null, slug, groupId)), undefined);
  return (
    <form action={action}>
      <SubmitButton size="sm" variant="ghost" disabled={state?.ok} aria-label={`Remind the leader of ${groupName}`}>
        <BellRing /> {state?.ok ? "Reminded" : "Remind"}
      </SubmitButton>
      {state?.error && <p className="mt-1 text-xs text-danger">{state.error}</p>}
    </form>
  );
}
