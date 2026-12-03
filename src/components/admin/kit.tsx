"use client";
import { Check, Copy } from "lucide-react";
import { useActionState, useState, type ReactNode } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { FormMessage, SubmitButton, type ActionState } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type Action = (s: ActionState, fd: FormData) => Promise<ActionState>;

/** useActionState that closes its dialog when the action succeeds, confirming with a toast. */
export function useDialogAction(action: Action, setOpen: (open: boolean) => void) {
  return useActionState(async (prev: ActionState, fd: FormData) => {
    const res = await action(prev, fd);
    if (res?.ok) {
      setOpen(false);
      if (res.message) toast(res.message);
    }
    return res;
  }, undefined);
}

export function CopyField({ value, label = "Link", className }: { value: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <input
        readOnly
        value={value}
        aria-label={label}
        onFocus={(e) => e.currentTarget.select()}
        className="h-10 min-w-0 flex-1 rounded-md border border-sand-200 bg-sand-50 px-3 font-mono text-[12px] text-sand-700"
      />
      <Button
        variant="secondary"
        size="md"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          } catch {
            /* clipboard unavailable: the input is selectable */
          }
        }}
        aria-label={`Copy ${label.toLowerCase()}`}
      >
        {copied ? <Check /> : <Copy />}
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

/** Hidden inputs helper. */
export function Hidden({ values }: { values: Record<string, string> }) {
  return (
    <>
      {Object.entries(values).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
    </>
  );
}

/**
 * A button that asks for confirmation in a dialog, then runs a server action.
 * Used for destructive or access-changing operations.
 */
export function ConfirmAction({
  action,
  values,
  trigger,
  title,
  description,
  confirmLabel,
  variant = "danger",
  triggerVariant = "ghost",
  triggerSize = "sm",
}: {
  action: Action;
  values: Record<string, string>;
  trigger: ReactNode;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  variant?: ButtonProps["variant"];
  triggerVariant?: ButtonProps["variant"];
  triggerSize?: ButtonProps["size"];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useDialogAction(action, setOpen);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={triggerVariant} size={triggerSize}>
          {trigger}
        </Button>
      </DialogTrigger>
      <DialogContent title={title} size="sm">
        <form action={formAction} className="flex flex-col gap-4">
          <Hidden values={values} />
          <div className="text-sm leading-relaxed text-sand-700">{description}</div>
          <FormMessage state={state?.error ? state : undefined} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton variant={variant}>{confirmLabel}</SubmitButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Form wrapper with inline success/error messaging for server actions. */
export function ActionForm({
  action,
  values,
  children,
  className,
  submit,
  submitVariant,
  encType,
}: {
  action: Action;
  values?: Record<string, string>;
  children?: ReactNode | ((state: ActionState) => ReactNode);
  className?: string;
  submit?: ReactNode;
  submitVariant?: ButtonProps["variant"];
  encType?: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className={cn("flex flex-col gap-4", className)} encType={encType}>
      {values && <Hidden values={values} />}
      <FormMessage state={state} />
      {typeof children === "function" ? children(state) : children}
      {submit && (
        <div>
          <SubmitButton variant={submitVariant}>{submit}</SubmitButton>
        </div>
      )}
    </form>
  );
}
