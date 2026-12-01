"use client";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { useSyncExternalStore } from "react";
import type { ActionState } from "./form";

type Toast = { id: number; message: string; tone: "success" | "error" };
let toasts: Toast[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Show a toast. Lives outside the component tree, so it survives the dialog/list item that triggered it unmounting. */
export function toast(message: string, tone: Toast["tone"] = "success") {
  const id = ++seq;
  toasts = [...toasts, { id, message, tone }].slice(-3);
  emit();
  setTimeout(() => dismiss(id), 5000);
}
function dismiss(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

/** Wraps a server action for useActionState: success messages become toasts. */
export function withToast<A extends unknown[]>(action: (state: ActionState, ...args: A) => Promise<ActionState>) {
  return async (state: ActionState, ...args: A): Promise<ActionState> => {
    const r = await action(state, ...args);
    if (r?.ok && r.message) toast(r.message);
    return r;
  };
}

export function Toaster() {
  const items = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => toasts,
    () => toasts,
  );
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-[70] flex flex-col items-center gap-2 px-4 lg:bottom-6">
      {items.map((t) => (
        <div
          key={t.id}
          role="status"
          className="pointer-events-auto flex max-w-md animate-rise items-start gap-2.5 rounded-lg bg-ink px-4 py-3 text-sm text-ivory shadow-pop"
        >
          {t.tone === "success" ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-300" /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" />}
          <span className="flex-1">{t.message}</span>
          <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss" className="-mr-1 text-ivory/60 hover:text-ivory">
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
