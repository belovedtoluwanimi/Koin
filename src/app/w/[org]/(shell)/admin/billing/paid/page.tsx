import { CircleCheck, CircleX, Clock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { RefreshWhilePending } from "@/components/admin/checkout";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { formatMoney } from "@/lib/money";
import { cn, formatDate } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { paymentResult } from "@/server/services/billing";

export const metadata: Metadata = { title: "Payment" };

export default async function PaidPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ reference?: string }> }) {
  const { org } = await params;
  const { reference = "" } = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("billing.manage")) return <AccessDenied what="billing" />;
  const r = reference ? await paymentResult(ctx, reference) : null;
  const base = `/w/${org}/admin/billing`;

  const view = !r
    ? { tone: "danger", icon: CircleX, title: "We couldn't find that payment", body: "If you were charged, it will show on the Billing page shortly: Paystack tells KOIN directly." }
    : r.status === "success"
      ? { tone: "ok", icon: CircleCheck, title: "Payment successful", body: `Thank you! Your ${r.planName} plan is active.` }
      : r.status === "pending"
        ? { tone: "wait", icon: Clock, title: "Confirming your payment", body: "Bank transfers and USSD can take a few minutes to confirm. This page updates by itself, and we'll also update your plan as soon as Paystack tells us." }
        : { tone: "danger", icon: CircleX, title: "The payment didn't go through", body: `You haven't been charged.${r.failureReason ? ` Paystack said: “${r.failureReason}”.` : ""} You can try again.` };
  const Icon = view.icon;

  return (
    <div className="mx-auto max-w-xl py-6">
      {r?.status === "pending" && <RefreshWhilePending />}
      <Card className="overflow-hidden" data-testid="payment-result">
        <div className={cn("flex flex-col items-center px-6 pb-6 pt-9 text-center", view.tone === "ok" ? "bg-emerald-50" : view.tone === "wait" ? "bg-warning-soft" : "bg-danger-soft")}>
          <span className={cn("grid size-16 place-items-center rounded-full bg-surface shadow-card", view.tone === "ok" ? "text-emerald-600" : view.tone === "wait" ? "text-warning" : "text-danger")}>
            <Icon className="size-9" strokeWidth={1.75} />
          </span>
          <h1 className="mt-4 font-serif text-[30px] leading-tight">{view.title}</h1>
          <p className="mt-2 max-w-md text-[15px] text-sand-700">{view.body}</p>
        </div>
        {r && (
          <dl className="flex flex-col gap-3 px-6 py-5 text-[14px]">
            <div className="flex justify-between gap-4">
              <dt className="text-sand-600">Plan</dt>
              <dd className="font-medium">
                {r.planName} · {r.interval === "year" ? "yearly" : "monthly"}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-sand-600">Amount</dt>
              <dd className="font-medium">{formatMoney(r.amountMinor, r.currency)}</dd>
            </div>
            {r.status === "success" && (
              <>
                <div className="flex justify-between gap-4">
                  <dt className="text-sand-600">Paid up until</dt>
                  <dd className="font-medium" data-testid="paid-until">
                    {formatDate(r.periodEnd)}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-sand-600">Paid with</dt>
                  <dd className="font-medium capitalize">{r.card && r.channel === "card" ? `${r.card.brand} ending ${r.card.last4}` : (r.channel?.replace(/_/g, " ") ?? "Paystack")}</dd>
                </div>
              </>
            )}
            <div className="flex justify-between gap-4">
              <dt className="text-sand-600">Reference</dt>
              <dd className="font-mono text-[12px] text-sand-500">{r.reference}</dd>
            </div>
            {r.status === "success" && r.card && r.channel === "card" && (
              <p className="mt-1 rounded-md bg-sand-50 px-3 py-2 text-[13px] text-sand-600">
                Your plan renews automatically on {formatDate(r.periodEnd)}. You can turn this off or remove the card on the Billing page.
              </p>
            )}
          </dl>
        )}
        <div className="flex flex-col gap-2 border-t border-sand-100 px-6 py-5 sm:flex-row sm:justify-end">
          {r && (r.status === "failed" || r.status === "abandoned") ? (
            <Button asChild>
              <Link href={`${base}/checkout?plan=${r.planCode}&interval=${r.interval}`}>Try again</Link>
            </Button>
          ) : (
            <Button asChild>
              <Link href={`/w/${org}`}>Go to your dashboard</Link>
            </Button>
          )}
          <Button asChild variant="secondary">
            <Link href={base}>Back to billing</Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}
