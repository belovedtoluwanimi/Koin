"use client";
import { Check, MessageCircle, Send, Users } from "lucide-react";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { createBroadcastAction, markBroadcastSentAction, previewBroadcastAction } from "@/app/w/[org]/(shell)/messages/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type Template = { id: string; name: string; body: string; channel: string; subject: string | null };
type Preview = Awaited<ReturnType<typeof previewBroadcastAction>>;

const STATUSES = [
  ["member", "Members"],
  ["regular", "Regulars"],
  ["visitor", "Visitors"],
  ["inactive", "Inactive"],
] as const;

export function BroadcastForm({
  slug,
  templates,
  groups,
  tags,
  ministries,
  emailOn,
}: {
  slug: string;
  templates: Template[];
  groups: { id: string; name: string }[];
  tags: string[];
  ministries: string[];
  emailOn: boolean;
}) {
  const [state, action] = useActionState(createBroadcastAction.bind(null, slug), undefined);
  const form = useRef<HTMLFormElement>(null);
  const body = useRef<HTMLTextAreaElement>(null);
  const [channel, setChannel] = useState("whatsapp");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [, startPreview] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const refresh = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!form.current) return;
      const fd = new FormData(form.current);
      startPreview(async () => setPreview(await previewBroadcastAction(slug, fd)));
    }, 250);
  };
  useEffect(refresh, []); // eslint-disable-line react-hooks/exhaustive-deps

  const p = preview?.ok ? preview : null;
  return (
    <form ref={form} action={action} onChange={refresh} className="flex flex-col gap-5">
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Broadcast name" hint="Only your team sees this.">
          {(f) => <Input {...f} name="name" required placeholder="Sunday reminder — 7 Dec" />}
        </Field>
        <Field label="Send by">
          {(f) => (
            <Select {...f} name="channel" value={channel} onChange={(e) => setChannel(e.target.value)}>
              <option value="whatsapp">WhatsApp</option>
              {emailOn && <option value="email">Email</option>}
            </Select>
          )}
        </Field>
      </div>

      <fieldset className="rounded-lg border border-sand-200 p-4">
        <legend className="px-1 text-[13px] font-semibold">Who should receive it?</legend>
        <div className="flex flex-wrap gap-2">
          {STATUSES.map(([v, l]) => (
            <label key={v} className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-sand-200 px-3 py-1.5 text-[13px] has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50 has-[:checked]:text-emerald-700">
              <input type="checkbox" name="status" value={v} defaultChecked={v !== "inactive"} className="accent-emerald-600" />
              {l}
            </label>
          ))}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Field label="Group" optional>
            {(f) => (
              <Select {...f} name="groupId" defaultValue="">
                <option value="">Any group</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Ministry" optional>
            {(f) => (
              <Select {...f} name="ministry" defaultValue="">
                <option value="">Any ministry</option>
                {ministries.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Tag" optional>
            {(f) => (
              <Select {...f} name="tag" defaultValue="">
                <option value="">Any tag</option>
                {tags.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <p className="mt-3 flex items-center gap-2 text-[13px] text-sand-600" aria-live="polite">
          <Users className="size-4 text-emerald-700" />
          {p ? (
            <span>
              <strong className="text-ink" data-testid="recipient-count">
                {p.reachable}
              </strong>{" "}
              {p.reachable === 1 ? "person" : "people"} will receive it
              {p.bySms > 0 && <span data-testid="by-sms"> ({p.bySms} by SMS, as they only agreed to SMS)</span>}
              {p.matched - p.reachable - p.noConsent > 0 && <> · {p.matched - p.reachable - p.noConsent} without {channel === "email" ? "an email address" : "a usable phone number"}</>}
              {p.noConsent > 0 && (
                <span data-testid="no-consent">
                  {" "}· {p.noConsent} left out because they {channel === "email" ? "unsubscribed" : "haven't agreed to WhatsApp messages or replied STOP"}
                </span>
              )}
              {p.sample.length > 0 && <span className="text-sand-500"> · {p.sample.join(", ")}{p.reachable > p.sample.length ? "…" : ""}</span>}
            </span>
          ) : (
            "Counting…"
          )}
        </p>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Start from a template" optional>
          {(f) => (
            <Select
              {...f}
              name="templateId"
              defaultValue=""
              onChange={(e) => {
                const t = templates.find((x) => x.id === e.target.value);
                if (t && body.current) body.current.value = t.body;
              }}
            >
              <option value="">Write your own</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {channel === "email" && <Field label="Subject">{(f) => <Input {...f} name="subject" required placeholder="A note from your church" />}</Field>}
      </div>
      <Field label="Message" hint="{{first_name}} and {{church_name}} are filled in for each person.">
        {(f) => <Textarea {...f} ref={body} name="body" rows={5} required placeholder="Hi {{first_name}}, join us this Sunday at 9am — we'd love to see you! — {{church_name}}" />}
      </Field>

      {p && channel === "whatsapp" && !p.automatic && (
        <p className="rounded-md bg-sand-50 px-3 py-2 text-[13px] text-sand-600">
          WhatsApp Business isn&apos;t connected, so KOIN will give you a list: tap each person to open WhatsApp with their personal message ready, and KOIN ticks
          them off as you go.
        </p>
      )}
      <div className="flex justify-end">
        <SubmitButton pendingLabel={p?.automatic ? "Sending…" : "Preparing…"} disabled={!p || p.reachable === 0}>
          <Send /> {p && !p.automatic ? `Prepare list for ${p.reachable}` : `Send to ${p?.reachable ?? 0}`}
        </SubmitButton>
      </div>
    </form>
  );
}

/** Tap-through WhatsApp sending for churches without WhatsApp Business. */
export function TapThroughList({
  slug,
  broadcastId,
  recipients,
}: {
  slug: string;
  broadcastId: string;
  recipients: { id: string; firstName: string; lastName: string; link: string | null; status: string | null }[];
}) {
  const [done, setDone] = useState(() => new Set(recipients.filter((r) => r.status).map((r) => r.id)));
  const [, start] = useTransition();
  const next = recipients.find((r) => !done.has(r.id));

  const open = (r: (typeof recipients)[number]) => {
    if (!r.link) return;
    window.open(r.link, "_blank", "noopener,noreferrer");
    setDone((s) => new Set(s).add(r.id));
    start(async () => {
      const res = await markBroadcastSentAction(slug, broadcastId, r.id);
      if (res?.error) toast(res.error, "error");
    });
  };

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 rounded-lg bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-emerald-800">
          <strong>{done.size}</strong> of {recipients.length} sent
          {next ? <> · next: {next.firstName}</> : " · all done"}
        </p>
        {next && (
          <Button type="button" onClick={() => open(next)}>
            <MessageCircle /> Open WhatsApp for {next.firstName}
          </Button>
        )}
      </div>
      <ul className="divide-y divide-sand-100">
        {recipients.map((r) => {
          const sent = done.has(r.id);
          return (
            <li key={r.id} className="flex items-center gap-3 py-2.5">
              <span className={cn("grid size-6 place-items-center rounded-full", sent ? "bg-emerald-600 text-white" : "border border-sand-300")}>{sent && <Check className="size-3.5" />}</span>
              <span className={cn("flex-1 text-sm", sent && "text-sand-500")}>
                {r.firstName} {r.lastName}
              </span>
              <Button type="button" size="sm" variant={sent ? "ghost" : "secondary"} onClick={() => open(r)} aria-label={`Open WhatsApp for ${r.firstName} ${r.lastName}`}>
                <MessageCircle /> {sent ? "Open again" : "Open"}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
