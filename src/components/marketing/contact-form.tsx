"use client";
import { useActionState } from "react";
import { contactAction } from "@/app/(marketing)/contact/actions";
import { CONTACT_TOPICS } from "@/app/(marketing)/contact/topics";
import { Field, FormMessage, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";

export function ContactForm() {
  const [state, action] = useActionState(contactAction, undefined);
  const fe = state?.fieldErrors;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate data-testid="contact-form">
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name" error={fe?.name}>
          {(p) => <Input {...p} name="name" autoComplete="name" required />}
        </Field>
        <Field label="Email" error={fe?.email}>
          {(p) => <Input {...p} name="email" type="email" autoComplete="email" required />}
        </Field>
        <Field label="Church" optional error={fe?.church}>
          {(p) => <Input {...p} name="church" autoComplete="organization" />}
        </Field>
        <Field label="Phone or WhatsApp" optional error={fe?.phone}>
          {(p) => <Input {...p} name="phone" type="tel" autoComplete="tel" />}
        </Field>
      </div>
      <Field label="What is it about?" error={fe?.topic}>
        {(p) => (
          <Select {...p} name="topic" defaultValue={CONTACT_TOPICS[0]}>
            {CONTACT_TOPICS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Message" error={fe?.message}>
        {(p) => <Textarea {...p} name="message" rows={6} required placeholder="How can we help? If it's about your church, tell us roughly how many people attend." />}
      </Field>
      {/* Honeypot: hidden from people, irresistible to bots. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Website <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div>
        <SubmitButton size="lg" variant="dark" pendingLabel="Sending…">
          Send message
        </SubmitButton>
      </div>
    </form>
  );
}
