"use client";
import { applyPilotAction, autoRenewAction, checkoutAction, removeCardAction, switchToFreeAction } from "@/app/w/[org]/(shell)/admin/billing/actions";
import { Input } from "@/components/ui/form";
import { ActionForm } from "./kit";

export function CheckoutButton({ slug, code, interval, label, variant }: { slug: string; code: string; interval: string; label: string; variant: "primary" | "secondary" }) {
  return <ActionForm action={checkoutAction} values={{ slug, plan: code, interval }} submit={label} submitVariant={variant} className="gap-3" />;
}

export function AutoRenewButton({ slug, renew }: { slug: string; renew: boolean }) {
  return (
    <ActionForm
      action={autoRenewAction}
      values={{ slug, renew: renew ? "on" : "off" }}
      submit={renew ? "Turn automatic renewal back on" : "Turn off automatic renewal"}
      submitVariant="secondary"
      className="gap-3"
    />
  );
}

export function RemoveCardButton({ slug }: { slug: string }) {
  return <ActionForm action={removeCardAction} values={{ slug }} submit="Remove card" submitVariant="ghost" className="gap-3" />;
}

export function SwitchToFreeButton({ slug }: { slug: string }) {
  return <ActionForm action={switchToFreeAction} values={{ slug }} submit="Switch to Free" submitVariant="secondary" className="gap-3" />;
}

export function PilotCodeForm({ slug }: { slug: string }) {
  return (
    <ActionForm action={applyPilotAction} values={{ slug }} submit="Apply" submitVariant="secondary" className="gap-3">
      <Input name="code" aria-label="Pilot code" placeholder="PILOT-XXXXXXXX" required className="max-w-xs uppercase" />
    </ActionForm>
  );
}
