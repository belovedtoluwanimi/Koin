"use client";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { deleteTemplateAction, retryMessageAction, saveTemplateAction } from "@/app/w/[org]/(shell)/messages/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";

type T = { id: string; name: string; category: string; channel: string; subject: string | null; body: string };

function TemplateForm({ slug, t }: { slug: string; t?: T }) {
  const [state, action] = useActionState(saveTemplateAction.bind(null, slug, t?.id ?? null), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Name" className="sm:col-span-2">
          {(p) => <Input {...p} name="name" defaultValue={t?.name} required />}
        </Field>
        <Field label="Category">{(p) => <Input {...p} name="category" defaultValue={t?.category ?? "Follow-up"} required />}</Field>
      </div>
      <Field label="Channel">
        {(p) => (
          <Select {...p} name="channel" defaultValue={t?.channel ?? "whatsapp"}>
            <option value="whatsapp">WhatsApp</option>
            <option value="email">Email</option>
            <option value="sms">SMS</option>
          </Select>
        )}
      </Field>
      <Field label="Subject (email only)" optional>
        {(p) => <Input {...p} name="subject" defaultValue={t?.subject ?? ""} />}
      </Field>
      <Field label="Message" hint="Variables: {{first_name}}, {{last_name}}, {{church_name}}">
        {(p) => <Textarea {...p} name="body" defaultValue={t?.body} rows={5} required />}
      </Field>
      <SubmitButton>Save template</SubmitButton>
    </form>
  );
}

export function TemplateButton({ slug, t }: { slug: string; t?: T }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        {t ? (
          <Button size="icon-sm" variant="ghost" aria-label={`Edit ${t.name}`}>
            <Pencil />
          </Button>
        ) : (
          <Button variant="secondary">
            <Plus /> New template
          </Button>
        )}
      </DialogTrigger>
      <DialogContent title={t ? "Edit template" : "New template"}>
        <TemplateForm slug={slug} t={t} />
      </DialogContent>
    </Dialog>
  );
}

export function DeleteTemplate({ slug, id, name }: { slug: string; id: string; name: string }) {
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  return confirm ? (
    <Button size="sm" variant="danger" disabled={pending} onClick={() => start(async () => void (await deleteTemplateAction(slug, id)))}>
      Delete
    </Button>
  ) : (
    <Button size="icon-sm" variant="ghost" aria-label={`Delete ${name}`} onClick={() => setConfirm(true)}>
      <Trash2 />
    </Button>
  );
}

export function RetryButton({ slug, id }: { slug: string; id: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => setMsg((await retryMessageAction(slug, id))?.error ?? null))}>
        Retry
      </Button>
      {msg && <span className="text-xs text-danger">{msg}</span>}
    </span>
  );
}
