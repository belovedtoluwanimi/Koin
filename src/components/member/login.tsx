"use client";
import { useActionState, useState } from "react";
import { requestCodeAction, verifyCodeAction, verifyLinkAction } from "@/app/m/[slug]/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, SubmitButton } from "@/components/ui/form";
import { useT } from "@/i18n/client";
import { rich } from "@/i18n/rich";

export function MemberLogin({ slug, church }: { slug: string; church: string }) {
  const t = useT();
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
          {rich(t("member.login.sent"), { b: (c) => <strong className="text-ink">{c}</strong>, who: sent.who, church })}
        </p>
        <FormMessage state={codeState} />
        <Field label={t("member.login.code")}>
          {(p) => <Input {...p} name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required autoFocus className="h-14 text-center text-2xl tracking-[0.4em] tabular" />}
        </Field>
        <SubmitButton size="lg" className="h-12 text-base">
          {t("member.login.signIn")}
        </SubmitButton>
        <Button variant="link" onClick={() => setSent(null)}>
          {t("member.login.different")}
        </Button>
      </form>
    );
  }
  return (
    <form action={ask} className="flex flex-col gap-5">
      <input type="hidden" name="slug" value={slug} />
      <FormMessage state={askState} />
      <Field label={t("member.login.identifier")} hint={t("member.login.identifierHint", { church })}>
        {(p) => <Input {...p} name="identifier" required autoComplete="username" className="h-12 text-base" placeholder={t("member.login.identifierPlaceholder")} />}
      </Field>
      <SubmitButton size="lg" className="h-12 text-base">
        {t("member.login.sendCode")}
      </SubmitButton>
    </form>
  );
}

/** The emailed link only signs in after a tap, so link-preview robots can't use it up. */
export function LinkSignIn({ slug, token }: { slug: string; token: string }) {
  const t = useT();
  const [state, action] = useActionState(verifyLinkAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="t" value={token} />
      <FormMessage state={state} />
      <SubmitButton size="lg" className="h-12 text-base">
        {t("member.login.signIn")}
      </SubmitButton>
    </form>
  );
}
