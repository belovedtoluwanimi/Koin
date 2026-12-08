"use client";
import { X } from "lucide-react";
import { useActionState, useState } from "react";
import { addAwayAction, removeAwayAction, respondServeAction } from "@/app/c/[slug]/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, SubmitButton, Textarea } from "@/components/ui/form";
import { useT } from "@/i18n/client";

export function ServeAnswer({ slug, token, status }: { slug: string; token: string; status: "pending" | "accepted" | "declined" }) {
  const t = useT();
  const [state, action] = useActionState(respondServeAction, undefined);
  const [declining, setDeclining] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <FormMessage state={state} />
      {declining ? (
        <form action={action} className="flex flex-col gap-3">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="answer" value="decline" />
          <Field label={t("public.serve.anything")} optional>
            {(p) => <Textarea {...p} name="reply" rows={2} maxLength={300} className="text-base" placeholder={t("public.serve.anythingPlaceholder")} />}
          </Field>
          <div className="flex flex-wrap gap-2">
            <SubmitButton size="lg" variant="danger">
              {t("public.serve.cant")}
            </SubmitButton>
            <Button size="lg" variant="ghost" onClick={() => setDeclining(false)}>
              {t("common.back")}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {status !== "accepted" && (
            <form action={action}>
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="token" value={token} />
              <input type="hidden" name="answer" value="accept" />
              <SubmitButton size="lg">{t("public.serve.yes")}</SubmitButton>
            </form>
          )}
          {status !== "declined" && (
            <Button size="lg" variant="secondary" onClick={() => setDeclining(true)}>
              {status === "accepted" ? t("public.serve.cantAfterAll") : t("public.serve.cant")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function AwayForm({ slug, token, today }: { slug: string; token: string; today: string }) {
  const t = useT();
  const [key, setKey] = useState(0);
  const [state, action] = useActionState(async (s: Parameters<typeof addAwayAction>[0], fd: FormData) => {
    const r = await addAwayAction(s, fd);
    if (r?.ok) setKey((k) => k + 1);
    return r;
  }, undefined);
  const fe = state?.fieldErrors;
  return (
    <form key={key} action={action} className="flex flex-col gap-3">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="token" value={token} />
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("public.serve.awayFrom")} error={fe?.startsOn}>
          {(p) => <Input {...p} name="startsOn" type="date" min={today} required className="h-12 text-base" />}
        </Field>
        <Field label={t("public.serve.until")} optional error={fe?.endsOn}>
          {(p) => <Input {...p} name="endsOn" type="date" min={today} className="h-12 text-base" />}
        </Field>
      </div>
      <Field label={t("public.serve.why")} optional>
        {(p) => <Input {...p} name="reason" maxLength={120} className="h-12 text-base" placeholder={t("public.serve.whyPlaceholder")} />}
      </Field>
      <div>
        <SubmitButton variant="secondary">{t("public.serve.addAway")}</SubmitButton>
      </div>
    </form>
  );
}

export function RemoveAway({ slug, token, id }: { slug: string; token: string; id: string }) {
  const t = useT();
  const [, action] = useActionState(removeAwayAction, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="id" value={id} />
      <SubmitButton variant="ghost" size="icon-sm" aria-label={t("public.serve.removeAway")}>
        <X />
      </SubmitButton>
    </form>
  );
}
