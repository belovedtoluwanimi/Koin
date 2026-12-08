"use client";
import { withToast } from "@/components/ui/toast";
import { MessageCircle, Send } from "lucide-react";
import { useActionState, useRef, useState, useTransition } from "react";
import { logWhatsAppAction, sendMessageAction } from "@/app/w/[org]/(shell)/messages/actions";
import { toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { renderTemplate, whatsAppLink } from "@/lib/phone";

type Template = { id: string; name: string; body: string; channel: string; subject: string | null };

export function MessageComposer({
  slug,
  personId,
  firstName,
  hasPhone,
  hasEmail,
  templates,
  whatsappConnected,
  smsConnected = false,
  waNumber,
  vars,
  consent = { whatsapp: null, email: null },
}: {
  slug: string;
  personId: string;
  firstName: string;
  hasPhone: boolean;
  hasEmail: boolean;
  templates: Template[];
  whatsappConnected: boolean;
  smsConnected?: boolean;
  /** The person's WhatsApp number in international digits, or null if their phone number is unusable. */
  waNumber: string | null;
  /** Values for {{first_name}}, {{last_name}}, {{church_name}}. */
  vars: Record<string, string>;
  /** Why KOIN can't message them automatically on each channel (no permission, STOP, unsubscribed), or null. */
  consent?: { whatsapp: string | null; email: string | null; sms?: string | null };
}) {
  const [state, action] = useActionState(withToast(sendMessageAction.bind(null, slug, personId)), undefined);
  const [channel, setChannel] = useState(hasPhone ? "whatsapp" : "email");
  const [templateId, setTemplateId] = useState("");
  const body = useRef<HTMLTextAreaElement>(null);
  const [showSchedule, setShowSchedule] = useState(false);
  const [logging, startLogging] = useTransition();

  /** Opens WhatsApp with the message typed in (synchronously, so popup blockers allow it), then records it. */
  const openWhatsApp = () => {
    const text = body.current?.value.trim() ?? "";
    if (!waNumber) return toast(`${firstName}'s phone number needs a country code before WhatsApp can open it.`, "error");
    if (!text) {
      body.current?.focus();
      return toast("Write a message first.", "error");
    }
    window.open(whatsAppLink(waNumber, renderTemplate(text, vars)), "_blank", "noopener,noreferrer");
    startLogging(async () => {
      const r = await logWhatsAppAction(slug, personId, text, templateId || null);
      if (r?.error) toast(r.error, "error");
      else toast(`WhatsApp opened — saved to ${firstName}'s history.`);
    });
  };
  const manualOnly = channel === "whatsapp" && !whatsappConnected;
  const blocked = channel === "whatsapp" ? consent.whatsapp : channel === "email" ? consent.email : smsConnected ? (consent.sms ?? null) : null;

  if (!hasPhone && !hasEmail) return <p className="text-sm text-sand-500">Add a phone number or email for {firstName} to send messages.</p>;

  return (
    <form action={action} className="flex flex-col gap-3">
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Channel">
          {(p) => (
            <Select {...p} name="channel" value={channel} onChange={(e) => setChannel(e.target.value)}>
              {hasPhone && <option value="whatsapp">WhatsApp</option>}
              {hasPhone && <option value="sms">{smsConnected ? "SMS" : "SMS (not connected)"}</option>}
              {hasEmail && <option value="email">Email</option>}
            </Select>
          )}
        </Field>
        <Field label="Template" optional>
          {(p) => (
            <Select
              {...p}
              name="templateId"
              value={templateId}
              onChange={(e) => {
                setTemplateId(e.target.value);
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
      </div>
      {channel === "email" && <Field label="Subject">{(p) => <Input {...p} name="subject" placeholder="A note from your church" />}</Field>}
      <Field label="Message" hint="Use {{first_name}} and {{church_name}} to personalise.">
        {(p) => <Textarea {...p} ref={body} name="body" rows={4} required placeholder={`Hi ${firstName}, we wanted to check in and see how you're doing.`} />}
      </Field>
      {!manualOnly &&
        (showSchedule ? (
          <Field label="Send later" optional>
            {(p) => <Input {...p} type="datetime-local" name="scheduledFor" />}
          </Field>
        ) : (
          <button type="button" onClick={() => setShowSchedule(true)} className="self-start text-[13px] text-emerald-700 hover:underline">
            Schedule for later
          </button>
        ))}
      {manualOnly && (
        <p className="rounded-md bg-sand-50 px-3 py-2 text-[13px] text-sand-600">
          This opens WhatsApp on your phone or computer with the message ready to send, and saves it to {firstName}&apos;s history.
          {waNumber ? null : <strong className="text-warning"> Add a country code to {firstName}&apos;s phone number first.</strong>}
        </p>
      )}
      {blocked && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-[13px] text-amber-900" data-testid="consent-warning">
          {blocked}
          {channel === "whatsapp" && " Only message them from your own WhatsApp if they've asked you to."}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {channel === "whatsapp" && (
          <Button type="button" variant={manualOnly ? "primary" : "secondary"} onClick={openWhatsApp} disabled={logging || !waNumber}>
            <MessageCircle /> Open in WhatsApp
          </Button>
        )}
        {!manualOnly && (
          <SubmitButton pendingLabel="Sending…" disabled={!!blocked}>
            <Send /> {channel === "whatsapp" ? "Send automatically" : "Send"}
          </SubmitButton>
        )}
      </div>
    </form>
  );
}
