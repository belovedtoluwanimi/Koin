"use client";
import { useState } from "react";
import { preferencesAction } from "@/app/w/[org]/(shell)/admin/actions";
import { Switch } from "@/components/ui/form";
import { ActionForm } from "./kit";

type Channels = { inApp: boolean; email: boolean; whatsapp: boolean };

export function PreferencesForm({ slug, types, prefs }: { slug: string; types: { key: string; label: string }[]; prefs: Record<string, Channels> }) {
  const [state, setState] = useState(prefs);
  const toggle = (k: string, c: keyof Channels, v: boolean) => setState((s) => ({ ...s, [k]: { ...s[k]!, [c]: v } }));
  const cols: [keyof Channels, string][] = [
    ["inApp", "In-app"],
    ["email", "Email"],
    ["whatsapp", "WhatsApp"],
  ];
  return (
    <ActionForm action={preferencesAction} values={{ slug }} submit="Save preferences">
      <div className="overflow-hidden rounded-md border border-sand-200">
        <div className="hidden grid-cols-[1fr_repeat(3,88px)] bg-sand-50 px-4 py-2 text-[12px] font-medium text-sand-500 sm:grid">
          <span>Notification</span>
          {cols.map(([, l]) => (
            <span key={l} className="text-center">
              {l}
            </span>
          ))}
        </div>
        <ul className="divide-y divide-sand-100">
          {types.map((t) => (
            <li key={t.key} className="grid grid-cols-3 items-center gap-y-3 px-4 py-3 sm:grid-cols-[1fr_repeat(3,88px)]">
              <span className="col-span-3 text-sm text-ink sm:col-span-1">{t.label}</span>
              {cols.map(([c, l]) => {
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
      <p className="text-[12px] text-sand-500">WhatsApp notifications are delivered only when your church has connected WhatsApp.</p>
    </ActionForm>
  );
}
