"use client";
import { useActionState } from "react";
import { reviewChangeAction } from "@/app/w/[org]/(shell)/people/actions";
import { SubmitButton } from "@/components/ui/form";
import { withToast } from "@/components/ui/toast";

export function ReviewButtons({ slug, id }: { slug: string; id: string }) {
  const [state, action] = useActionState(withToast(reviewChangeAction), undefined);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {(["approve", "reject"] as const).map((d) => (
        <form key={d} action={action}>
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="decision" value={d} />
          <SubmitButton size="sm" variant={d === "approve" ? "primary" : "secondary"}>
            {d === "approve" ? "Approve" : "Turn down"}
          </SubmitButton>
        </form>
      ))}
      {state?.error && <p className="w-full text-[13px] text-danger">{state.error}</p>}
    </div>
  );
}
