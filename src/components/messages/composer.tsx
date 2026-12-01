"use client";
import { withToast } from "@/components/ui/toast";
import { Send } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { sendMessageAction } from "@/app/w/[org]/(shell)/messages/actions";
import { Field, FormMessage, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";

type Template = { id: string; name: string; body: string; channel: string; subject: string | null };

export function MessageComposer({
  slug,
  personId,
  firstName,
  hasPhone,
  hasEmail,
  templates,
  whatsappConnected,
}: {
  slug: string;
  personId: string;
  firstName: string;
  hasPhone: boolean;
  hasEmail: boolean;
  templates: Template[];
  whatsappConnected: boolean;
}) {
  const [state, action] = useActionState(withToast(sendMessageAction.bind(null, slug, personId)), undefined);
  const [channel, setChannel] = useState(hasPhone ? "whatsapp" : "email");
  const [templateId, setTemplateId] = useState("");
  const body = useRef<HTMLTextAreaElement>(null);
  const [showSchedule, setShowSchedule] = useState(false);

  if (!hasPhone && !hasEmail) return <p className="text-sm text-sand-500">Add a phone number or email for {firstName} to send messages.</p>;

  return (
    <form action={action} className="flex flex-col gap-3">
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Channel">
          {(p) => (
            <Select {...p} name="channel" value={channel} onChange={(e) => setChannel(e.target.value)}>
              {hasPhone && <option value="whatsapp">WhatsApp{whatsappConnected ? "" : " (not connected)"}</option>}
              {hasPhone && <option value="sms">SMS (not connected)</option>}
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
      {showSchedule ? (
        <Field label="Send later" optional>
          {(p) => <Input {...p} type="datetime-local" name="scheduledFor" />}
        </Field>
      ) : (
        <button type="button" onClick={() => setShowSchedule(true)} className="self-start text-[13px] text-emerald-700 hover:underline">
          Schedule for later
        </button>
      )}
      {channel === "whatsapp" && !whatsappConnected && (
        <p className="rounded-md bg-warning-soft px-3 py-2 text-[13px] text-warning">
          WhatsApp isn&apos;t connected yet, so this will be saved to {firstName}&apos;s history as &ldquo;Not sent&rdquo;. An administrator can connect it in Integrations.
        </p>
      )}
      <div className="flex justify-end">
        <SubmitButton pendingLabel="Sending…">
          <Send /> Send
        </SubmitButton>
      </div>
    </form>
  );
}
