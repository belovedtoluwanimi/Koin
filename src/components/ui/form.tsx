"use client";
import { Switch as RSwitch } from "radix-ui";
import { useFormStatus } from "react-dom";
import { useEffect, useId, useState, type ComponentProps, type ReactNode } from "react";
import { CircleAlert, CircleCheck, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { useTOrEnglish } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { Button, type ButtonProps } from "./button";

const control =
  "w-full rounded-md border border-sand-200 bg-surface px-3 text-[15px] text-ink shadow-card placeholder:text-sand-400 transition-colors hover:border-sand-300 focus:border-emerald-500 focus:outline-none focus:ring-3 focus:ring-emerald-500/15 disabled:bg-sand-100 disabled:text-sand-500 aria-[invalid=true]:border-danger sm:text-sm";

export function Input({ className, ...props }: ComponentProps<"input">) {
  if (props.type === "password") return <PasswordInput className={className} {...props} />;
  return <input className={cn(control, "h-11 sm:h-10", className)} {...props} />;
}

/** Password box with a show/hide button, so people can check what they typed. */
function PasswordInput({ className, ...props }: ComponentProps<"input">) {
  const [visible, setVisible] = useState(false);
  const t = useTOrEnglish();
  return (
    <div className={cn("relative", className?.includes("max-w") && className.match(/max-w-\S+/)?.[0])}>
      <input {...props} type={visible ? "text" : "password"} className={cn(control, "h-11 pr-11 sm:h-10", className)} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-pressed={visible}
        title={visible ? t("form.hidePassword") : t("form.showPassword")}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-md text-sand-500 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-emerald-500"
      >
        {visible ? <EyeOff className="size-[18px]" aria-hidden /> : <Eye className="size-[18px]" aria-hidden />}
        <span className="sr-only">{visible ? t("form.hidePassword") : t("form.showPassword")}</span>
      </button>
    </div>
  );
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(control, "min-h-24 py-2.5 leading-relaxed", className)} {...props} />;
}

export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        control,
        "h-11 appearance-none bg-surface [background-image:url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 20 20%22 fill=%22%237d7767%22><path d=%22M5.5 7.5 10 12l4.5-4.5%22 stroke=%22%237d7767%22 stroke-width=%221.6%22 fill=%22none%22 stroke-linecap=%22round%22/></svg>')] bg-[length:18px] bg-[right_10px_center] bg-no-repeat pr-9 sm:h-10",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label className={cn("text-[13px] font-medium text-sand-700", className)} {...props} />;
}

/** Label + control + hint/error, wired up for screen readers. */
export function Field({
  label,
  hint,
  error,
  children,
  className,
  optional,
}: {
  label: string;
  hint?: ReactNode;
  error?: string[] | string;
  children: (props: { id: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) => ReactNode;
  className?: string;
  optional?: boolean;
}) {
  const id = useId();
  const t = useTOrEnglish();
  const msg = Array.isArray(error) ? error[0] : error;
  const describedBy = msg ? `${id}-err` : hint ? `${id}-hint` : undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {optional && <span className="ml-1 font-normal text-sand-400">{t("form.optional")}</span>}
      </Label>
      {children({ id, "aria-invalid": msg ? true : undefined, "aria-describedby": describedBy })}
      {msg ? (
        <p id={`${id}-err`} className="text-[13px] text-danger" data-form-error="">
          {msg}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-[13px] text-sand-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Checkbox({ label, description, className, ...props }: ComponentProps<"input"> & { label: ReactNode; description?: ReactNode }) {
  const id = useId();
  return (
    <label htmlFor={props.id ?? id} className={cn("flex cursor-pointer items-start gap-3 py-1", className)}>
      <input
        id={props.id ?? id}
        type="checkbox"
        className="mt-0.5 size-[18px] shrink-0 cursor-pointer rounded-[5px] border-sand-300 accent-emerald-600"
        {...props}
      />
      <span className="flex flex-col">
        <span className="text-sm text-ink">{label}</span>
        {description && <span className="text-[13px] text-sand-500">{description}</span>}
      </span>
    </label>
  );
}

export function Switch({ className, ...props }: ComponentProps<typeof RSwitch.Root>) {
  return (
    <RSwitch.Root
      className={cn(
        "relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full bg-sand-300 transition-colors data-[state=checked]:bg-emerald-600 disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <RSwitch.Thumb className="block size-5 translate-x-0.5 rounded-full bg-surface shadow transition-transform data-[state=checked]:translate-x-[18px]" />
    </RSwitch.Root>
  );
}

export function SubmitButton({ children, pendingLabel, ...props }: ButtonProps & { pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" {...props} loading={pending}>
      {pending ? (pendingLabel ?? children) : children}
    </Button>
  );
}

/** Inside a form: shows a spinner in place of its children while the form is submitting (for custom-styled submit buttons). */
export function PendingIcon({ children, className }: { children: ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return pending ? <LoaderCircle className={cn("animate-spin", className)} aria-hidden /> : <>{children}</>;
}

export type ActionState = { ok?: boolean; message?: string; error?: string; fieldErrors?: Record<string, string[]>; data?: unknown } | undefined;

export function FormMessage({ state, className }: { state: ActionState; className?: string }) {
  if (!state || (!state.error && !state.message)) return null;
  const ok = !state.error;
  return (
    <div
      role={ok ? "status" : "alert"}
      data-form-error={ok ? undefined : ""}
      className={cn(
        "flex items-start gap-2 rounded-md px-3 py-2.5 text-sm animate-fade-in",
        ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger",
        className,
      )}
    >
      {ok ? <CircleCheck className="mt-0.5 size-4 shrink-0" /> : <CircleAlert className="mt-0.5 size-4 shrink-0" />}
      <span>{state.error ?? state.message}</span>
    </div>
  );
}

/**
 * React resets a `<form action={…}>` after every submission — including ones
 * the server rejected, which wipes everything the person typed. Mounted once
 * at the root, this cancels that reset whenever the form is showing an error
 * (a FormMessage or Field error, marked with `data-form-error`), so people can
 * fix the one bad field instead of re-typing the whole form. Successful
 * submissions still reset as usual.
 */
export function KeepInputOnFormError() {
  useEffect(() => {
    const onReset = (e: Event) => {
      if (e.target instanceof HTMLFormElement && e.target.querySelector("[data-form-error]")) e.preventDefault();
    };
    document.addEventListener("reset", onReset, true);
    return () => document.removeEventListener("reset", onReset, true);
  }, []);
  return null;
}
