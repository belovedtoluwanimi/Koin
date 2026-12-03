import type { Metadata } from "next";
import { AccessDenied } from "@/components/app/access-denied";
import { PlanButton } from "@/components/admin/billing";
import { Badge, Card, PageHeader, Progress } from "@/components/ui/primitives";
import { LIMIT_LABELS } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import type { PlanLimits } from "@/server/db/schema";
import { billingOverview } from "@/server/services/admin";

export const metadata: Metadata = { title: "Billing" };

const price = (cents: number | null) => (cents === null ? "Let's talk" : cents === 0 ? "Free" : `$${(cents / 100).toFixed(0)}/mo`);

export default async function BillingPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("billing.manage")) return <AccessDenied what="billing" />;
  const { plan, usage, plans } = await billingOverview(ctx);
  const keys = Object.keys(LIMIT_LABELS) as (keyof PlanLimits)[];

  return (
    <>
      <PageHeader eyebrow="Administration" title="Billing" description="Your plan and how much of it you're using." />
      <Card className="mb-8 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold">{plan?.name ?? "Free"} plan</h2>
          <Badge tone={plan?.status === "active" ? "emerald" : "warning"} dot>
            {plan?.status === "active" ? "Active" : (plan?.status ?? "Active")}
          </Badge>
        </div>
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
                    {used.toLocaleString()} {max === null ? <span className="font-normal text-sand-500">· unlimited</span> : `/ ${max.toLocaleString()}`}
                  </span>
                </dt>
                <dd className="mt-2">{max !== null ? <Progress value={pct} label={`${LIMIT_LABELS[k]} usage`} /> : <div className="h-1.5 rounded-full bg-emerald-100" />}</dd>
              </div>
            );
          })}
        </dl>
      </Card>

      <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-[0.08em] text-sand-500">Plans</h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {plans.map((p) => {
          const current = p.code === plan?.code;
          return (
            <Card key={p.code} className={cn("flex flex-col p-5", current && "ring-2 ring-emerald-600")}>
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">{p.name}</h3>
                {current && <Badge tone="emerald">Current</Badge>}
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight">{price(p.priceMonthlyCents)}</p>
              <p className="mt-2 text-[13px] text-sand-600">{p.description}</p>
              <ul className="mt-4 flex flex-col gap-1.5 text-[13px] text-sand-700">
                {keys.map((k) => (
                  <li key={k}>
                    <span className="font-medium text-ink">{p.limits[k] === null ? "Unlimited" : p.limits[k]!.toLocaleString()}</span> · {LIMIT_LABELS[k]}
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-5">
                {current ? (
                  <p className="text-[13px] text-sand-500">You&apos;re on this plan.</p>
                ) : p.code === "free" ? (
                  <PlanButton slug={org} code={p.code} label="Switch to Free" variant="secondary" />
                ) : (
                  // Online payments aren't live yet: say so up front instead of offering a button that can only fail.
                  <p className="text-[13px] text-sand-600">Contact Grove Connect to {p.code === "enterprise" ? "set this up" : "upgrade"}.</p>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      <p className="mt-6 text-[13px] text-sand-500">
        Online payments aren&apos;t enabled yet. To change to a paid plan, contact Grove Connect — your workspace keeps working in the meantime.
      </p>
    </>
  );
}
