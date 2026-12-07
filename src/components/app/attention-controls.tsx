"use client";
import { AlarmClock, Check, Undo2 } from "lucide-react";
import { useTransition } from "react";
import { bringBackAttentionAction, setAttentionAsideAction } from "@/app/w/[org]/(shell)/attention-actions";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

type Res = { error?: string; message?: string } | undefined;
function useRun() {
  const [pending, start] = useTransition();
  return [
    pending,
    (fn: () => Promise<Res>) =>
      start(async () => {
        const r = await fn();
        toast(r?.error ?? r?.message ?? "Done.", r?.error ? "error" : "success");
      }),
  ] as const;
}

/** "Handled" and "Snooze" for one attention item. */
export function AttentionActions({ slug, itemKey, title }: { slug: string; itemKey: string; title: string }) {
  const [pending, run] = useRun();
  return (
    <div className="flex shrink-0 gap-1 sm:flex-col">
      <Button size="sm" variant="ghost" disabled={pending} aria-label={`Mark “${title}” as handled`} onClick={() => run(() => setAttentionAsideAction(slug, itemKey, "handled"))}>
        <Check /> Handled
      </Button>
      <Button size="sm" variant="ghost" disabled={pending} aria-label={`Snooze “${title}” for a week`} onClick={() => run(() => setAttentionAsideAction(slug, itemKey, "snoozed"))}>
        <AlarmClock /> Snooze
      </Button>
    </div>
  );
}

export function BringBackButton({ slug, itemKey, title }: { slug: string; itemKey: string; title: string }) {
  const [pending, run] = useRun();
  return (
    <Button size="sm" variant="ghost" disabled={pending} aria-label={`Bring back “${title}”`} onClick={() => run(() => bringBackAttentionAction(slug, itemKey))}>
      <Undo2 /> Bring back
    </Button>
  );
}
