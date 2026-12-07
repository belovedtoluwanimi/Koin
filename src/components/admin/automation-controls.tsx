"use client";
import { RotateCcw, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { deleteAutomationAction, retryRunAction, setAutomationEnabledAction } from "@/app/w/[org]/(shell)/admin/automations/actions";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/form";
import { toast } from "@/components/ui/toast";

type Res = { error?: string; message?: string } | undefined;
function useRun() {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Res>, after?: (r: Res) => void) =>
    start(async () => {
      const r = await fn();
      if (r?.error || r?.message) toast(r?.error ?? r?.message ?? "", r?.error ? "error" : "success");
      after?.(r);
    });
  return [pending, run] as const;
}

/** Switches an automation on or off. */
export function AutomationSwitch({ slug, id, name, enabled }: { slug: string; id: string; name: string; enabled: boolean }) {
  const [on, setOn] = useState(enabled);
  const [pending, run] = useRun();
  return (
    <Switch
      checked={on}
      disabled={pending}
      aria-label={`${name}: ${on ? "on" : "off"}`}
      onCheckedChange={(v) => {
        setOn(v);
        run(() => setAutomationEnabledAction(slug, id, v), (r) => r?.error && setOn(!v));
      }}
    />
  );
}

export function RetryRunButton({ slug, runId }: { slug: string; runId: string }) {
  const [pending, run] = useRun();
  return (
    <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => retryRunAction(slug, runId))}>
      <RotateCcw /> {pending ? "Retrying…" : "Retry"}
    </Button>
  );
}

export function DeleteAutomationButton({ slug, id, name }: { slug: string; id: string; name: string }) {
  const [pending, run] = useRun();
  return (
    <Button
      variant="ghost"
      className="text-danger"
      disabled={pending}
      onClick={() => {
        if (confirm(`Delete “${name}”? It stops straight away and its history is removed. Messages already sent stay sent.`)) run(() => deleteAutomationAction(slug, id));
      }}
    >
      <Trash2 /> Delete
    </Button>
  );
}
