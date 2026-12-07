"use client";
import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { myWhatsAppAction, preferencesAction } from "@/app/w/[org]/(shell)/admin/actions";
import { Field, Input, SubmitButton, Switch } from "@/components/ui/form";
import { ActionForm } from "./kit";

type Channels = { inApp: boolean; email: boolean; whatsapp: boolean; push: boolean };

/** The team member's own WhatsApp number for alerts, with a real test send. */
export function WhatsAppNumberForm({ slug, phone, connected }: { slug: string; phone: string | null; connected: boolean }) {
  if (!connected) {
    return (
      <p className="flex items-start gap-2 rounded-md bg-sand-50 px-4 py-3 text-[13px] text-sand-600">
        <MessageCircle className="mt-0.5 size-4 shrink-0" />
        Alerts on WhatsApp become available once your church connects WhatsApp Business in Administration → Integrations.
      </p>
    );
  }
  return (
    <ActionForm action={myWhatsAppAction} values={{ slug }}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field label="Your WhatsApp number" optional hint="Alerts come from the church's WhatsApp Business number." className="sm:max-w-xs sm:flex-1">
          {(p) => <Input {...p} name="phone" type="tel" autoComplete="tel" defaultValue={phone ?? ""} placeholder="+234 803 123 4567" />}
        </Field>
        <div className="flex gap-2">
          <SubmitButton variant="secondary" name="intent" value="save">
            Save number
          </SubmitButton>
          {phone && (
            <SubmitButton variant="ghost" name="intent" value="test">
              Send me a test
            </SubmitButton>
          )}
        </div>
      </div>
      <p className="text-[12px] text-sand-500">
        If you haven&apos;t messaged the church&apos;s number in the last 24 hours, WhatsApp only delivers through the church&apos;s approved template. Care alerts never include names.
      </p>
    </ActionForm>
  );
}

export function PreferencesForm({
  slug,
  types,
  prefs,
  whatsappTypes = [],
  showPush = false,
}: {
  slug: string;
  types: { key: string; label: string }[];
  prefs: Record<string, Channels>;
  /** Types that can go to WhatsApp; empty when the church hasn't connected it or you have no number. */
  whatsappTypes?: readonly string[];
  /** Shown once at least one of your devices has push on. */
  showPush?: boolean;
}) {
  const [state, setState] = useState(prefs);
  const toggle = (k: string, c: keyof Channels, v: boolean) => setState((s) => ({ ...s, [k]: { ...s[k]!, [c]: v } }));
  const cols: [keyof Channels, string][] = [
    ["inApp", "In-app"],
    ["email", "Email"],
    ...(showPush ? ([["push", "Phone & PC"]] as [keyof Channels, string][]) : []),
    ...(whatsappTypes.length ? ([["whatsapp", "WhatsApp"]] as [keyof Channels, string][]) : []),
  ];
  const n = cols.length;
  const grid = ["", "", "sm:grid-cols-[1fr_repeat(2,88px)]", "sm:grid-cols-[1fr_repeat(3,88px)]", "sm:grid-cols-[1fr_repeat(4,88px)]"][n];
  const mobileCols = ["", "", "grid-cols-2", "grid-cols-3", "grid-cols-4"][n];
  const span = ["", "", "col-span-2", "col-span-3", "col-span-4"][n];
  return (
    <ActionForm action={preferencesAction} values={showPush ? { slug, pushShown: "1" } : { slug }} submit="Save preferences">
      <div className="overflow-hidden rounded-md border border-sand-200">
        <div className={`hidden bg-sand-50 ${grid} px-4 py-2 text-[12px] font-medium text-sand-500 sm:grid`}>
          <span>Notification</span>
          {cols.map(([, l]) => (
            <span key={l} className="text-center">
              {l}
            </span>
          ))}
        </div>
        <ul className="divide-y divide-sand-100">
          {types.map((t) => (
            <li key={t.key} className={`grid items-center gap-y-3 px-4 py-3 ${mobileCols} ${grid}`}>
              <span className={`text-sm text-ink sm:col-span-1 ${span}`}>{t.label}</span>
              {cols.map(([c, l]) => {
                if (c === "whatsapp" && !whatsappTypes.includes(t.key)) return <span key={c} aria-hidden />;
                const on = state[t.key]?.[c] ?? false;
                return (
                  <label key={c} className="flex items-center gap-2 text-[12px] text-sand-500 sm:justify-center">
                    <Switch checked={on} onCheckedChange={(v) => toggle(t.key, c, v)} aria-label={`${t.label}: ${l}`} />
                    <span className="sm:sr-only">{l}</span>
                    {on && <input type="hidden" name={`${t.key}:${c}`} value="on" />}
                  </label>
                );
              })}
            </li>
          ))}
        </ul>
      </div>
    </ActionForm>
  );
}
