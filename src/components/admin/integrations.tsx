"use client";
import { connectWhatsAppAction, disconnectAction } from "@/app/w/[org]/(shell)/admin/actions";
import { Field, Input } from "@/components/ui/form";
import { ActionForm, ConfirmAction } from "./kit";

export function WhatsAppConnectForm({ slug, connected }: { slug: string; connected: boolean }) {
  return (
    <ActionForm action={connectWhatsAppAction} values={{ slug }} submit={connected ? "Update credentials" : "Verify & connect"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Phone number ID" hint="From Meta → WhatsApp → API setup.">
          {(p) => <Input {...p} name="phoneNumberId" inputMode="numeric" required autoComplete="off" placeholder="e.g. 109876543210987" />}
        </Field>
        <Field label="Permanent access token" hint="Stored encrypted. Never shown again.">
          {(p) => <Input {...p} name="accessToken" type="password" required autoComplete="off" placeholder="EAAG…" />}
        </Field>
      </div>
    </ActionForm>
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
      description="Your credentials will be deleted. Messages will be recorded as “Not sent” until you reconnect."
      confirmLabel="Disconnect"
    />
  );
}
