"use client";
import { X } from "lucide-react";
import { useActionState, useState } from "react";
import { addAwayAction, removeAwayAction, respondServeAction } from "@/app/c/[slug]/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, SubmitButton, Textarea } from "@/components/ui/form";

export function ServeAnswer({ slug, token, status }: { slug: string; token: string; status: "pending" | "accepted" | "declined" }) {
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
          <Field label="Anything you'd like to say?" optional>
            {(p) => <Textarea {...p} name="reply" rows={2} maxLength={300} className="text-base" placeholder="e.g. I'll be travelling that weekend" />}
          </Field>
          <div className="flex flex-wrap gap-2">
            <SubmitButton size="lg" variant="danger">
              I can&apos;t make it
            </SubmitButton>
            <Button size="lg" variant="ghost" onClick={() => setDeclining(false)}>
              Back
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
              <SubmitButton size="lg">Yes, I&apos;ll serve</SubmitButton>
            </form>
          )}
          {status !== "declined" && (
            <Button size="lg" variant="secondary" onClick={() => setDeclining(true)}>
              {status === "accepted" ? "I can't make it after all" : "I can't make it"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function AwayForm({ slug, token, today }: { slug: string; token: string; today: string }) {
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
        <Field label="Away from" error={fe?.startsOn}>
          {(p) => <Input {...p} name="startsOn" type="date" min={today} required className="h-12 text-base" />}
        </Field>
        <Field label="Until" optional error={fe?.endsOn}>
          {(p) => <Input {...p} name="endsOn" type="date" min={today} className="h-12 text-base" />}
        </Field>
      </div>
      <Field label="Why" optional>
        {(p) => <Input {...p} name="reason" maxLength={120} className="h-12 text-base" placeholder="e.g. Travelling" />}
      </Field>
      <div>
        <SubmitButton variant="secondary">Add dates I&apos;m away</SubmitButton>
      </div>
    </form>
  );
}

export function RemoveAway({ slug, token, id }: { slug: string; token: string; id: string }) {
  const [, action] = useActionState(removeAwayAction, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="id" value={id} />
      <SubmitButton variant="ghost" size="icon-sm" aria-label="Remove these dates">
        <X />
      </SubmitButton>
    </form>
  );
}
