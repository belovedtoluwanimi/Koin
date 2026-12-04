"use client";
import { Check, Copy, Download, ShieldCheck, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import {
  beginTwoFactorAction,
  confirmTwoFactorAction,
  disableTwoFactorAction,
  regenerateCodesAction,
  signOutDeviceAction,
  signOutOthersAction,
} from "@/app/account/security/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, SubmitButton } from "@/components/ui/form";

/** Turning two-step verification on: scan, confirm with a code, save backup codes. */
export function TwoFactorSetup() {
  const router = useRouter();
  const [started, begin] = useActionState(beginTwoFactorAction, undefined);
  const [confirmed, confirm] = useActionState(confirmTwoFactorAction, undefined);
  const setup = started?.data as { qr: string; secret: string } | undefined;
  const codes = (confirmed?.data as { codes?: string[] } | undefined)?.codes;

  if (codes) {
    return (
      <div className="flex flex-col gap-4" data-testid="backup-codes">
        <FormMessage state={confirmed} />
        <BackupCodes codes={codes} />
        <div>
          <Button variant="dark" onClick={() => router.refresh()}>
            I&apos;ve saved my backup codes
          </Button>
        </div>
      </div>
    );
  }

  if (!setup) {
    return (
      <form action={begin} className="flex flex-col gap-4">
        <FormMessage state={started} />
        <p className="max-w-xl text-[15px] text-sand-700">
          Each time you sign in, KOIN will also ask for a 6-digit code from an app on your phone, so a stolen password alone can&apos;t open your
          church&apos;s information. You&apos;ll need a free authenticator app such as Google Authenticator, Microsoft Authenticator or Authy.
        </p>
        <div>
          <SubmitButton variant="dark" pendingLabel="Preparing…">
            <Smartphone /> Set up two-step verification
          </SubmitButton>
        </div>
      </form>
    );
  }

  return (
    <div className="grid gap-8 md:grid-cols-[220px_1fr]">
      <div>
        {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL generated on the server */}
        <img src={setup.qr} alt="QR code to scan with your authenticator app" width={220} height={220} className="rounded-lg border border-sand-200" />
        <p className="mt-3 text-[12px] text-sand-500">Can&apos;t scan? Enter this key in the app instead:</p>
        <code className="mt-1 block break-all rounded bg-sand-100 px-2 py-1.5 font-mono text-[12px]" data-testid="totp-secret">
          {setup.secret}
        </code>
      </div>
      <form action={confirm} className="flex flex-col gap-4">
        <ol className="list-decimal space-y-2 pl-5 text-[15px] text-sand-700">
          <li>Open your authenticator app and add an account (usually the + button).</li>
          <li>Scan this QR code, or type the key shown under it.</li>
          <li>Enter the 6-digit code the app shows for KOIN.</li>
        </ol>
        <FormMessage state={confirmed} />
        <Field label="6-digit code" error={confirmed?.fieldErrors?.code}>
          {(p) => (
            <Input
              {...p}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              required
              className="max-w-[180px] text-center font-mono text-xl tracking-[0.3em]"
            />
          )}
        </Field>
        <div>
          <SubmitButton variant="dark" pendingLabel="Checking…">
            Turn on two-step verification
          </SubmitButton>
        </div>
      </form>
    </div>
  );
}

export function BackupCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  const text = `KOIN backup codes\nEach code works once. Keep them somewhere safe.\n\n${codes.join("\n")}\n`;
  return (
    <div className="rounded-lg border border-warning/30 bg-warning-soft/40 p-5">
      <p className="font-semibold">Save your backup codes now</p>
      <p className="mt-1 text-[14px] text-sand-700">
        If you lose your phone, each of these codes lets you sign in once. This is the only time they&apos;re shown. Print them, or save them somewhere safe
        other than this phone.
      </p>
      <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1.5 font-mono text-[15px] sm:grid-cols-5" data-testid="backup-code-list">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            void navigator.clipboard.writeText(text);
            setCopied(true);
          }}
        >
          {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
        </Button>
        <Button asChild variant="secondary" size="sm">
          <a href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`} download="koin-backup-codes.txt">
            <Download /> Download
          </a>
        </Button>
      </div>
    </div>
  );
}

function PasswordConfirm({ submit, variant, children }: { submit: string; variant?: "dark" | "danger" | "secondary"; children?: React.ReactNode }) {
  return (
    <>
      {children}
      <Field label="Your password">{(p) => <Input {...p} name="password" type="password" autoComplete="current-password" required className="max-w-xs" />}</Field>
      <div>
        <SubmitButton variant={variant}>{submit}</SubmitButton>
      </div>
    </>
  );
}

export function TwoFactorManage({ backupCodesLeft }: { backupCodesLeft: number }) {
  const [regen, regenerate] = useActionState(regenerateCodesAction, undefined);
  const [off, disable] = useActionState(disableTwoFactorAction, undefined);
  const codes = (regen?.data as { codes?: string[] } | undefined)?.codes;
  return (
    <div className="flex flex-col gap-8">
      <p className="flex items-center gap-2 text-[15px]">
        <ShieldCheck className="size-5 text-emerald-600" /> You have <strong>{backupCodesLeft}</strong> unused backup code{backupCodesLeft === 1 ? "" : "s"}.
      </p>
      <form action={regenerate} className="flex flex-col gap-3">
        <h3 className="font-semibold">Make new backup codes</h3>
        <FormMessage state={regen} />
        {codes ? <BackupCodes codes={codes} /> : <PasswordConfirm submit="Make new backup codes" variant="secondary" />}
      </form>
      <form action={disable} className="flex flex-col gap-3 border-t border-sand-200 pt-6">
        <h3 className="font-semibold">Turn off two-step verification</h3>
        <p className="text-[14px] text-sand-600">Your account will be protected by your password alone. Your church may require two-step verification, in which case you&apos;ll be asked to turn it back on.</p>
        <FormMessage state={off} />
        <PasswordConfirm submit="Turn off" variant="danger" />
      </form>
    </div>
  );
}

export function SignOutDevice({ device }: { device: string }) {
  const [state, action] = useActionState(signOutDeviceAction, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="device" value={device} />
      {state?.error && <p className="mb-1 text-[12px] text-danger">{state.error}</p>}
      <SubmitButton variant="ghost" size="sm" pendingLabel="Signing out…">
        Sign out
      </SubmitButton>
    </form>
  );
}

export function SignOutOthers() {
  const [state, action] = useActionState(signOutOthersAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-3">
      <FormMessage state={state} />
      <div>
        <SubmitButton variant="secondary" pendingLabel="Signing out…">
          Sign out of all other devices
        </SubmitButton>
      </div>
    </form>
  );
}
