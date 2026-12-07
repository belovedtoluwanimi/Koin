"use client";
import Link from "next/link";
import { useActionState } from "react";
import {
  changePasswordAction,
  requestResetAction,
  resendVerificationAction,
  resetPasswordAction,
  signInAction,
  signUpAction,
  updateProfileAction,
  verifyEmailAction,
} from "@/app/(auth)/actions";
import { Field, FormMessage, Input, PendingIcon, SubmitButton } from "@/components/ui/form";

export function LoginForm({ next }: { next?: string }) {
  const [state, action] = useActionState(signInAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={next ?? ""} />
      <FormMessage state={state} />
      <Field label="Email">{(p) => <Input {...p} name="email" type="email" autoComplete="email" required autoFocus />}</Field>
      <Field label="Password">
        {(p) => <Input {...p} name="password" type="password" autoComplete="current-password" required />}
      </Field>
      <div className="-mt-1 text-right">
        <Link href="/forgot-password" className="text-[13px] text-emerald-700 hover:underline">
          Forgot password?
        </Link>
      </div>
      <SubmitButton size="lg" pendingLabel="Signing in…">
        Sign in
      </SubmitButton>
    </form>
  );
}

export function SignupForm({ next, email }: { next?: string; email?: string }) {
  const [state, action] = useActionState(signUpAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={next ?? ""} />
      <FormMessage state={state} />
      <Field label="Your name" error={state?.fieldErrors?.name}>
        {(p) => <Input {...p} name="name" autoComplete="name" required autoFocus placeholder="Pastor David Adeyemi" />}
      </Field>
      <Field label="Work email" error={state?.fieldErrors?.email}>
        {(p) => <Input {...p} name="email" type="email" autoComplete="email" defaultValue={email} required />}
      </Field>
      <Field label="Password" hint="At least 10 characters, with a number or symbol." error={state?.fieldErrors?.password}>
        {(p) => <Input {...p} name="password" type="password" autoComplete="new-password" required />}
      </Field>
      <SubmitButton size="lg" pendingLabel="Creating your account…">
        Create account
      </SubmitButton>
      <p className="text-center text-xs text-sand-500">
        By continuing you agree to treat the people in your care with confidentiality and respect.
      </p>
    </form>
  );
}

export function ForgotForm() {
  const [state, action] = useActionState(requestResetAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <FormMessage state={state} />
      <Field label="Email">{(p) => <Input {...p} name="email" type="email" autoComplete="email" required autoFocus />}</Field>
      <SubmitButton size="lg" pendingLabel="Sending…">
        Send reset link
      </SubmitButton>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetPasswordAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="token" value={token} />
      <FormMessage state={state} />
      <Field label="New password" hint="At least 10 characters, with a number or symbol." error={state?.fieldErrors?.password}>
        {(p) => <Input {...p} name="password" type="password" autoComplete="new-password" required autoFocus />}
      </Field>
      <SubmitButton size="lg" pendingLabel="Saving…">
        Set new password
      </SubmitButton>
    </form>
  );
}

export function VerifyForm({ token }: { token: string }) {
  const [state, action] = useActionState(verifyEmailAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <FormMessage state={state} />
      <SubmitButton size="lg" pendingLabel="Confirming…">
        Confirm my email
      </SubmitButton>
    </form>
  );
}

export function ResendVerification() {
  const [state, action] = useActionState(resendVerificationAction, undefined);
  return (
    <form action={action} className="inline">
      {state ? (
        <span className="text-[13px]">{state.error ?? state.message}</span>
      ) : (
        <button type="submit" className="inline-flex items-center gap-1.5 text-[13px] font-medium underline underline-offset-2">
          <PendingIcon className="size-3.5">{null}</PendingIcon>
          Resend link
        </button>
      )}
    </form>
  );
}

export function ProfileForm({ name }: { name: string }) {
  const [state, action] = useActionState(updateProfileAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="Name" error={state?.fieldErrors?.form}>
        {(p) => <Input {...p} name="name" defaultValue={name} required />}
      </Field>
      <div>
        <SubmitButton>Save profile</SubmitButton>
      </div>
    </form>
  );
}

export function PasswordForm() {
  const [state, action] = useActionState(changePasswordAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="Current password" error={state?.fieldErrors?.current}>
        {(p) => <Input {...p} name="current" type="password" autoComplete="current-password" required />}
      </Field>
      <Field label="New password" hint="At least 10 characters, with a number or symbol." error={state?.fieldErrors?.password}>
        {(p) => <Input {...p} name="password" type="password" autoComplete="new-password" required />}
      </Field>
      <div>
        <SubmitButton variant="secondary">Update password</SubmitButton>
      </div>
    </form>
  );
}
