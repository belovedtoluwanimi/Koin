import { ArrowLeft, Check, CreditCard, Landmark, LockKeyhole, Smartphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/app/access-denied";
import { FilterTabs } from "@/components/app/filters";
import { PayButton } from "@/components/admin/checkout";
import { Badge, Card } from "@/components/ui/primitives";
import { formatMoney } from "@/lib/money";
import { LIMIT_LABELS, type BillingInterval } from "@/lib/plans";
import { formatDate } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import type { PlanLimits } from "@/server/db/schema";
import { NotFoundError } from "@/server/errors";
import { paystackConfigured, paystackMode } from "@/server/integrations/paystack";
import { checkoutPreview, type CheckoutPreview } from "@/server/services/billing";

export const metadata: Metadata = { title: "Checkout" };

const INCLUDED: Record<keyof PlanLimits, string> = {
  people: "people",
  teamUsers: "team members",
  whatsappMessagesPerMonth: "WhatsApp messages a month",
  smsPerMonth: "SMS a month (through your own Termii account)",
  automations: "automations",
  storageMb: "MB of storage for files and pictures",
};

function whatHappens(p: CheckoutPreview) {
  const until = formatDate(p.paidUntil);
  const period = p.interval === "year" ? "year" : "month";
  switch (p.kind) {
    case "renew":
      return `This adds another ${period} to your ${p.plan.name} plan. You'll be paid up until ${until}.`;
    case "after_pilot":
      return `Your free time continues until ${formatDate(p.current.end)}. This payment starts after it, so you're paid up until ${until}.`;
    case "switch":
      return `${p.plan.name} starts today. The unused days of your ${p.current.planName} plan are added on, so it runs until ${until}.`;
    default:
      return `${p.plan.name} starts as soon as you pay and runs until ${until}.`;
  }
}

export default async function CheckoutPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ plan?: string; interval?: string }> }) {
  const { org } = await params;
  const sp = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("billing.manage")) return <AccessDenied what="billing" />;
  const interval: BillingInterval = sp.interval === "year" ? "year" : "month";
  let p: CheckoutPreview;
  try {
    p = await checkoutPreview(ctx, sp.plan ?? "", interval);
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
  const base = `/w/${org}/admin/billing`;
  const amount = formatMoney(p.amountMinor, p.plan.currency);
  const keys = Object.keys(LIMIT_LABELS) as (keyof PlanLimits)[];
  const online = paystackConfigured();
  const test = paystackMode() === "test";

  return (
    <div className="mx-auto max-w-5xl">
      <Link href={`${base}?interval=${interval}`} className="mb-5 inline-flex items-center gap-1.5 text-[13px] text-sand-600 hover:text-ink">
        <ArrowLeft className="size-4" /> Back to plans
      </Link>
      <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-emerald-700">Checkout</p>
      <h1 className="mt-1 font-serif text-[34px] leading-tight sm:text-[40px]">KOIN {p.plan.name}</h1>
      <p className="mt-1 max-w-2xl text-[15px] text-sand-600">{p.plan.description}</p>

      {test && (
        <p className="mt-5 rounded-lg border border-warning/20 bg-warning-soft px-4 py-3 text-sm text-warning" data-testid="test-mode">
          <strong>Test mode:</strong> no real money is taken. Use Paystack&apos;s test card 4084 0840 8408 4081.
        </p>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-6">
          <Card className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold">How often do you want to pay?</h2>
              <FilterTabs
                label="Billing period"
                active={interval}
                items={[
                  { key: "month", label: "Monthly", href: `${base}/checkout?plan=${p.plan.code}&interval=month` },
                  { key: "year", label: "Yearly · 2 months free", href: `${base}/checkout?plan=${p.plan.code}&interval=year` },
                ]}
              />
            </div>
            <p className="mt-3 text-[14px] text-sand-600">
              {interval === "year"
                ? `${amount} a year, which works out at ${formatMoney(Math.round(p.amountMinor / 12), p.plan.currency)} a month. You get twelve months for the price of ten.`
                : `${amount} a month. Pay yearly instead and get two months free.`}
            </p>
          </Card>

          <Card className="p-5 sm:p-6">
            <h2 className="font-semibold">What&apos;s included</h2>
            <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
              {keys.filter((k) => p.plan.limits[k] !== 0).map((k) => (
                <li key={k} className="flex items-start gap-2 text-[14px] text-sand-700">
                  <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                  <span>
                    <span className="font-medium text-ink">{p.plan.limits[k] === null ? "Unlimited" : p.plan.limits[k]!.toLocaleString()}</span> {INCLUDED[k]}
                  </span>
                </li>
              ))}
              {["Follow-up, care and prayer", "Sunday school and house fellowships", "Announcements and WhatsApp", "Attendance, events and serving"].map((f) => (
                <li key={f} className="flex items-start gap-2 text-[14px] text-sand-700">
                  <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                  {f}
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-5 sm:p-6">
            <h2 className="font-semibold">What happens when you pay</h2>
            <ol className="mt-4 flex flex-col gap-3 text-[14px] text-sand-700">
              <li className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-emerald-50 text-[12px] font-semibold text-emerald-700">1</span>
                <span>A secure Paystack window opens on this page. Pay by card, bank transfer or USSD.</span>
              </li>
              <li className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-emerald-50 text-[12px] font-semibold text-emerald-700">2</span>
                <span data-testid="what-happens">{whatHappens(p)}</span>
              </li>
              <li className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-emerald-50 text-[12px] font-semibold text-emerald-700">3</span>
                <span>
                  If you pay by card, Paystack keeps it safe so your plan renews automatically on {formatDate(p.paidUntil)}. You can turn that off any time. Paying by transfer or USSD?
                  We&apos;ll remind you a week before.
                </span>
              </li>
            </ol>
          </Card>
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          <Card className="overflow-hidden" data-testid="order-summary">
            <div className="border-b border-sand-100 bg-sand-50 px-5 py-4">
              <h2 className="font-semibold">Order summary</h2>
            </div>
            <dl className="flex flex-col gap-3 px-5 py-5 text-[14px]">
              <div className="flex justify-between gap-4">
                <dt className="text-sand-600">Plan</dt>
                <dd className="font-medium">
                  {p.plan.name} {p.kind === "renew" && <Badge tone="emerald">Renewal</Badge>}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-sand-600">Billed</dt>
                <dd className="font-medium">{interval === "year" ? "Yearly" : "Monthly"}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-sand-600">Paid up until</dt>
                <dd className="font-medium" data-testid="paid-until">
                  {formatDate(p.paidUntil)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-sand-600">Receipt sent to</dt>
                <dd className="min-w-0 truncate font-medium">{p.email}</dd>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-4 border-t border-sand-100 pt-4">
                <dt className="font-semibold">Total today</dt>
                <dd className="text-right">
                  <span className="text-[26px] font-semibold tracking-tight" data-testid="total">
                    {amount}
                  </span>
                  <span className="block text-[12px] text-sand-500">VAT included</span>
                </dd>
              </div>
            </dl>
            <div className="px-5 pb-5">
              {p.problem ? (
                <p role="alert" className="mb-3 rounded-md bg-danger-soft px-3 py-2 text-[13px] text-danger">
                  {p.problem}
                </p>
              ) : null}
              {online ? (
                <PayButton slug={org} plan={p.plan.code} interval={interval} amountLabel={amount} disabled={!!p.problem} />
              ) : (
                <p className="rounded-md bg-sand-100 px-3 py-2 text-[13px] text-sand-700">Online payment is being switched on. Contact the KOIN team to upgrade.</p>
              )}
              <div className="mt-4 flex items-center justify-center gap-4 text-[12px] text-sand-500">
                <span className="inline-flex items-center gap-1">
                  <CreditCard className="size-3.5" /> Card
                </span>
                <span className="inline-flex items-center gap-1">
                  <Landmark className="size-3.5" /> Transfer
                </span>
                <span className="inline-flex items-center gap-1">
                  <Smartphone className="size-3.5" /> USSD
                </span>
              </div>
              <p className="mt-3 flex items-start justify-center gap-1.5 text-center text-[12px] text-sand-500">
                <LockKeyhole className="mt-0.5 size-3.5 shrink-0" />
                <span>Secured by Paystack. Your card details go straight to Paystack and never touch KOIN.</span>
              </p>
              <p className="mt-3 text-center text-[12px] text-sand-500">
                By paying you agree to our{" "}
                <Link href="/terms" className="text-emerald-700 hover:underline">
                  Terms
                </Link>{" "}
                and{" "}
                <Link href="/refunds" className="text-emerald-700 hover:underline">
                  Refund policy
                </Link>
                .
              </p>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
