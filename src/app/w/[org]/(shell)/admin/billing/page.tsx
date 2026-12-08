import type { Metadata } from "next";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { FilterTabs } from "@/components/app/filters";
import { AutoRenewButton, PilotCodeForm, RemoveCardButton, SwitchToFreeButton } from "@/components/admin/billing";
import { Button } from "@/components/ui/button";
import { Badge, Card, PageHeader, Progress } from "@/components/ui/primitives";
import { formatMoney } from "@/lib/money";
import { LIMIT_LABELS, priceFor, type BillingInterval } from "@/lib/plans";
import { cn, formatDate } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import type { PlanLimits } from "@/server/db/schema";
import { billingOverview, GRACE_DAYS } from "@/server/services/billing";

export const metadata: Metadata = { title: "Billing" };

const NOTICES: Record<string, { tone: "emerald" | "warning" | "danger"; text: string }> = {
  success: { tone: "emerald", text: "Payment received — thank you! Your plan is active." },
  pending: { tone: "warning", text: "Your payment is still being confirmed (bank transfers can take a few minutes). This page will update once Paystack confirms it." },
  failed: { tone: "danger", text: "The payment didn't go through, and you haven't been charged. You can try again." },
  error: { tone: "danger", text: "We couldn't confirm the payment just now. If you were charged, it will show here shortly — Paystack tells us directly." },
};

export default async function BillingPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ interval?: string; payment?: string }> }) {
  const { org } = await params;
  const sp = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("billing.manage")) return <AccessDenied what="billing" />;
  const { plan, usage, subscription: sub, plans, payments, promo, online, mode } = await billingOverview(ctx);
  const interval: BillingInterval = sp.interval === "month" ? "month" : sp.interval === "year" ? "year" : (sub?.interval ?? "month");
  const keys = Object.keys(LIMIT_LABELS) as (keyof PlanLimits)[];
  const notice = sp.payment ? NOTICES[sp.payment] : undefined;
  const base = `/w/${org}/admin/billing`;
  const end = sub?.currentPeriodEnd ?? null;
  const pilot = sub?.source === "pilot";
  const paid = sub?.source === "paid";

  const status = (() => {
    if (!sub || sub.planCode === "free") return { tone: "neutral" as const, label: "Free", detail: "Upgrade whenever you need more room." };
    if (sub.status === "past_due")
      return {
        tone: "danger" as const,
        label: "Needs renewing",
        detail: `Your plan ended on ${end ? formatDate(end) : "—"}. KOIN keeps working until ${sub.pastDueSince ? formatDate(new Date(sub.pastDueSince.getTime() + GRACE_DAYS * 86_400_000)) : "soon"}, then moves to Free. Nothing is deleted.`,
      };
    if (!end) return { tone: "emerald" as const, label: "Active", detail: "Arranged with the KOIN team. Contact us about any changes." };
    if (pilot) return { tone: "emerald" as const, label: "Pilot", detail: `Free until ${end ? formatDate(end) : "—"} as part of the KOIN pilot. Thank you for helping us build KOIN.` };
    if (sub.cancelAtPeriodEnd) return { tone: "warning" as const, label: "Ending", detail: `Runs until ${end ? formatDate(end) : "—"}, then moves to Free.` };
    if (paid && sub.hasCard) return { tone: "emerald" as const, label: "Active", detail: `Renews automatically on ${end ? formatDate(end) : "—"} for ${formatMoney(sub.pricePaidMinor ?? 0)}.` };
    return { tone: "emerald" as const, label: "Active", detail: `Paid until ${end ? formatDate(end) : "—"}. We'll remind you a week before so you can renew by card, transfer or USSD.` };
  })();

  return (
    <>
      <PageHeader eyebrow="Administration" title="Billing" description="Your plan, what you're using, and payments." />
      {mode === "test" && (
        <p className="mb-6 rounded-lg border border-warning/20 bg-warning-soft px-4 py-3 text-sm text-warning" data-testid="test-mode">
          <strong>Test mode:</strong> payments use Paystack&apos;s test system and no real money is taken. Use Paystack&apos;s test card 4084 0840 8408 4081.
        </p>
      )}
      {notice && (
        <p role="status" className={cn("mb-6 rounded-lg px-4 py-3 text-sm", notice.tone === "emerald" ? "bg-emerald-50 text-emerald-800" : notice.tone === "warning" ? "bg-warning-soft text-warning" : "bg-danger-soft text-danger")}>
          {notice.text}
        </p>
      )}

      <Card className="mb-8 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold" data-testid="current-plan">
            {plan?.name ?? "Free"} plan
          </h2>
          <Badge tone={status.tone} dot>
            {status.label}
          </Badge>
          {sub?.interval && paid && <span className="text-[13px] text-sand-500">Billed {sub.interval === "year" ? "yearly" : "monthly"}</span>}
        </div>
        <p className="mt-1.5 text-[14px] text-sand-600" data-testid="plan-status">
          {status.detail}
        </p>

        {paid && (
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-sand-100 pt-4 text-[13px]">
            {sub?.card ? (
              <span className="text-sand-700">
                Card: <span className="font-medium capitalize text-ink">{sub.card.brand}</span> ending {sub.card.last4} · expires {sub.card.expMonth}/{sub.card.expYear.slice(-2)}
              </span>
            ) : (
              <span className="text-sand-600">No saved card — you&apos;ll pay each period by card, transfer or USSD.</span>
            )}
            <div className="flex flex-wrap gap-2">
              {sub?.hasCard && sub.status === "active" && <AutoRenewButton slug={org} renew={sub.cancelAtPeriodEnd} />}
              {sub?.hasCard && <RemoveCardButton slug={org} />}
            </div>
          </div>
        )}

        <dl className="mt-6 grid gap-x-10 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
          {keys.map((k) => {
            const max = plan?.limits[k] ?? null;
            const used = usage[k];
            const pct = max ? (used / max) * 100 : 0;
            return (
              <div key={k}>
                <dt className="flex items-baseline justify-between gap-2 text-[13px] text-sand-600">
                  <span>{LIMIT_LABELS[k]}</span>
                  <span className={cn("tabular font-medium text-ink", pct >= 90 && "text-danger")}>
                    {max === 0 ? (
                      <span className="font-normal text-sand-500">Not in this plan</span>
                    ) : (
                      <>
                        {used.toLocaleString()} {max === null ? <span className="font-normal text-sand-500">· unlimited</span> : `/ ${max.toLocaleString()}`}
                      </>
                    )}
                  </span>
                </dt>
                <dd className="mt-2">{max !== null ? <Progress value={pct} label={`${LIMIT_LABELS[k]} usage`} /> : <div className="h-1.5 rounded-full bg-emerald-100" />}</dd>
              </div>
            );
          })}
        </dl>
      </Card>

      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-sand-500">Plans</h2>
        <FilterTabs
          label="Billing period"
          active={interval}
          items={[
            { key: "month", label: "Monthly", href: `${base}?interval=month` },
            { key: "year", label: "Yearly · 2 months free", href: `${base}?interval=year` },
          ]}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {plans.map((p) => {
          const current = p.code === plan?.code;
          const amount = priceFor(p, interval);
          const renewing = current && paid && sub?.interval === interval;
          return (
            <Card key={p.code} className={cn("flex flex-col p-5", current && "ring-2 ring-emerald-600")} data-testid={`plan-${p.code}`}>
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">{p.name}</h3>
                {current && <Badge tone="emerald">Current</Badge>}
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight">
                {amount === 0 ? "Free" : formatMoney(amount, p.currency)}
                {amount > 0 && <span className="ml-1 text-sm font-normal text-sand-500">/ {interval}</span>}
              </p>
              {amount > 0 && interval === "year" && <p className="text-xs text-emerald-700">{formatMoney(Math.round(amount / 12), p.currency)} a month, two months free</p>}
              <p className="mt-2 text-[13px] text-sand-600">{p.description}</p>
              <ul className="mt-4 flex flex-col gap-1.5 text-[13px] text-sand-700">
                {keys.map((k) => (
                  <li key={k}>
                    <span className="font-medium text-ink">{p.limits[k] === null ? "Unlimited" : p.limits[k]!.toLocaleString()}</span> · {LIMIT_LABELS[k]}
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-5">
                {p.code === "free" ? (
                  current ? (
                    <p className="text-[13px] text-sand-500">You&apos;re on this plan.</p>
                  ) : sub?.cancelAtPeriodEnd ? (
                    <p className="text-[13px] text-sand-500">You&apos;ll move here when your period ends.</p>
                  ) : (
                    <SwitchToFreeButton slug={org} />
                  )
                ) : !online ? (
                  <p className="text-[13px] text-sand-600">Online payment is being switched on. Contact the KOIN team to upgrade.</p>
                ) : (
                  <Button asChild variant={current ? "secondary" : "primary"} className="w-full">
                    <Link href={`${base}/checkout?plan=${p.code}&interval=${interval}`}>
                      {renewing ? "Pay for another period" : current && pilot ? "Pay now (starts after pilot)" : current ? `Switch to ${interval === "year" ? "yearly" : "monthly"}` : `Choose ${p.name}`}
                    </Link>
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      <p className="mt-4 text-[13px] text-sand-500">
        Prices are in naira and include VAT. Pay securely with Paystack by card, bank transfer or USSD. Cards are saved for automatic renewal (you can turn it off any time).
        Changing plan starts the new plan today, and any unused paid days are added on as extra days. By paying you agree to our{" "}
        <Link href="/terms" className="text-emerald-700 hover:underline">Terms</Link> and{" "}
        <Link href="/refunds" className="text-emerald-700 hover:underline">Refund policy</Link>.
      </p>

      {payments.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-[0.08em] text-sand-500">Payments</h2>
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-sand-200 text-sand-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5 font-medium">Plan</th>
                  <th className="px-4 py-2.5 font-medium">Amount</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sand-100">
                {payments.map((pay) => (
                  <tr key={pay.id}>
                    <td className="px-4 py-2.5">{formatDate(pay.paidAt ?? pay.createdAt)}</td>
                    <td className="px-4 py-2.5">
                      {plans.find((x) => x.code === pay.planCode)?.name ?? pay.planCode} · {pay.interval === "year" ? "yearly" : "monthly"}
                      {pay.kind === "renewal" && <span className="text-sand-500"> (renewal)</span>}
                    </td>
                    <td className="tabular px-4 py-2.5">{formatMoney(pay.amountMinor, pay.currency)}</td>
                    <td className="px-4 py-2.5">
                      <Badge tone={pay.status === "success" ? "emerald" : "danger"}>{pay.status === "success" ? "Paid" : pay.status === "abandoned" ? "Not completed" : "Failed"}</Badge>
                      {pay.status !== "success" && pay.failureReason && <span className="ml-2 text-sand-500">{pay.failureReason}</span>}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[12px] text-sand-500">{pay.reference}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </section>
      )}

      {!promo && (
        <section className="mt-10 max-w-xl">
          <h2 className="mb-1 text-[13px] font-semibold uppercase tracking-[0.08em] text-sand-500">Pilot code</h2>
          <p className="mb-3 text-[13px] text-sand-600">Were you invited to the KOIN pilot? Enter the code from your link.</p>
          <PilotCodeForm slug={org} />
        </section>
      )}
    </>
  );
}
