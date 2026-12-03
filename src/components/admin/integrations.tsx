"use client";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { connectWhatsAppAction, disconnectAction, saveWhatsAppTemplateAction, testWhatsAppAction } from "@/app/w/[org]/(shell)/admin/actions";
import { Field, Input } from "@/components/ui/form";
import { ActionForm, ConfirmAction } from "./kit";

function TemplateFields({ name, language }: { name?: string; language?: string }) {
  return (
    <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
      <Field label="Approved template name" optional hint="A Utility template whose body has one variable, e.g. “{{1}}”. Used when it's been 24h+ since the person last messaged you.">
        {(p) => <Input {...p} name="templateName" defaultValue={name} autoComplete="off" placeholder="church_message" />}
      </Field>
      <Field label="Language code" optional>
        {(p) => <Input {...p} name="templateLanguage" defaultValue={language} autoComplete="off" placeholder="en" />}
      </Field>
    </div>
  );
}

export function WhatsAppConnectForm({ slug, connected }: { slug: string; connected: boolean }) {
  return (
    <ActionForm action={connectWhatsAppAction} values={{ slug }} submit={connected ? "Update credentials" : "Verify & connect"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Phone number ID" hint="Meta → your app → WhatsApp → API setup.">
          {(p) => <Input {...p} name="phoneNumberId" inputMode="numeric" required autoComplete="off" placeholder="e.g. 109876543210987" />}
        </Field>
        <Field label="Permanent access token" hint="From a System User in Meta Business settings. Stored encrypted; never shown again.">
          {(p) => <Input {...p} name="accessToken" type="password" required autoComplete="off" placeholder="EAAG…" />}
        </Field>
      </div>
      {!connected && <TemplateFields />}
    </ActionForm>
  );
}

export function WhatsAppTemplateForm({ slug, current }: { slug: string; current?: string }) {
  const [name, lang] = current ? [current.replace(/\s*\(.*\)$/, ""), current.match(/\(([^)]+)\)/)?.[1]] : [];
  return (
    <ActionForm action={saveWhatsAppTemplateAction} values={{ slug }} submit="Save template" submitVariant="secondary">
      <TemplateFields name={name} language={lang} />
    </ActionForm>
  );
}

export function WhatsAppTestForm({ slug }: { slug: string }) {
  return (
    <ActionForm action={testWhatsAppAction} values={{ slug }} submit="Send test message" submitVariant="secondary">
      <Field label="Send a test to" hint="Your own WhatsApp number. Uses an approved template, so it works any time.">
        {(p) => <Input {...p} name="phone" type="tel" required autoComplete="tel" placeholder="+234 803 123 4567" />}
      </Field>
    </ActionForm>
  );
}

export function CopyValue({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-md border border-sand-200 bg-sand-50 px-3 py-2">
      <span className="shrink-0 text-xs text-sand-500">{label}</span>
      <code className="min-w-0 flex-1 truncate text-[13px] text-ink">{value}</code>
      <button
        type="button"
        aria-label={`Copy ${label}`}
        className="grid size-7 shrink-0 place-items-center rounded text-sand-500 hover:bg-sand-200/60 hover:text-ink"
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
      </button>
    </div>
  );
}

export function DisconnectWhatsApp({ slug }: { slug: string }) {
  return (
    <ConfirmAction
      action={disconnectAction}
      values={{ slug }}
      trigger="Disconnect"
      triggerVariant="danger"
      title="Disconnect WhatsApp?"
      description="Your credentials will be deleted. Your team can still use “Open in WhatsApp” from their own phones."
      confirmLabel="Disconnect"
    />
  );
}
