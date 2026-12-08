"use client";
import { useActionState, useState } from "react";
import { requestCodeAction, verifyCodeAction, verifyLinkAction } from "@/app/m/[slug]/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, SubmitButton } from "@/components/ui/form";

export function MemberLogin({ slug, church }: { slug: string; church: string }) {
  const [sent, setSent] = useState<{ key: string; who: string } | null>(null);
  const [askState, ask] = useActionState(async (s: Parameters<typeof requestCodeAction>[0], fd: FormData) => {
    const r = await requestCodeAction(s, fd);
    if (r?.ok) setSent(r.data as { key: string; who: string });
    return r;
  }, undefined);
  const [codeState, check] = useActionState(verifyCodeAction, undefined);

  if (sent) {
    return (
      <form action={check} className="flex flex-col gap-5">
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="key" value={sent.key} />
        <p className="text-[16px] text-sand-700">
          If <strong className="text-ink">{sent.who}</strong> is in {church}&apos;s records, we&apos;ve sent a 6-digit code to it. It can take a minute to arrive.
        </p>
        <FormMessage state={codeState} />
        <Field label="Your code">
          {(p) => <Input {...p} name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required autoFocus className="h-14 text-center text-2xl tracking-[0.4em] tabular" />}
        </Field>
        <SubmitButton size="lg" className="h-12 text-base">
          Sign in
        </SubmitButton>
        <Button variant="link" onClick={() => setSent(null)}>
          Use a different email or number, or send a new code
        </Button>
      </form>
    );
  }
  return (
    <form action={ask} className="flex flex-col gap-5">
      <input type="hidden" name="slug" value={slug} />
      <FormMessage state={askState} />
      <Field label="Email or phone number" hint={`The one ${church} has for you.`}>
        {(p) => <Input {...p} name="identifier" required autoComplete="username" className="h-12 text-base" placeholder="you@example.com or 0803 123 4567" />}
      </Field>
      <SubmitButton size="lg" className="h-12 text-base">
        Send me a code
      </SubmitButton>
    </form>
  );
}

/** The emailed link only signs in after a tap, so link-preview robots can't use it up. */
export function LinkSignIn({ slug, token }: { slug: string; token: string }) {
  const [state, action] = useActionState(verifyLinkAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="t" value={token} />
      <FormMessage state={state} />
      <SubmitButton size="lg" className="h-12 text-base">
        Sign in
      </SubmitButton>
    </form>
  );
}
