import type { PlanLimits } from "@/server/db/schema";

export type PlanCode = "free" | "starter" | "growth" | "enterprise";
export type BillingInterval = "month" | "year";

/**
 * Subscription plans, priced in naira (kobo, VAT included). Limits are
 * enforced server-side by assertWithinLimit(); `null` = unlimited.
 *
 * How these prices were worked out (running costs, Paystack fees, VAT and
 * break-even) is in docs/pricing.md. A year costs ten months: two free.
 */
export const PLANS: {
  code: PlanCode;
  name: string;
  description: string;
  currency: "NGN";
  priceMonthlyMinor: number;
  priceYearlyMinor: number;
  limits: PlanLimits;
}[] = [
  {
    code: "free",
    name: "Free",
    description: "For church plants and house fellowships getting started with intentional follow-up.",
    currency: "NGN",
    priceMonthlyMinor: 0,
    priceYearlyMinor: 0,
    limits: { people: 150, teamUsers: 3, whatsappMessagesPerMonth: 300, smsPerMonth: 0, automations: 1, storageMb: 100 },
  },
  {
    code: "starter",
    name: "Starter",
    description: "For small churches building a care and follow-up rhythm.",
    currency: "NGN",
    priceMonthlyMinor: 4_500_00,
    priceYearlyMinor: 45_000_00,
    limits: { people: 500, teamUsers: 10, whatsappMessagesPerMonth: 3_000, smsPerMonth: 0, automations: 5, storageMb: 1_000 },
  },
  {
    code: "growth",
    name: "Growth",
    description: "For growing churches with several ministries, groups and teams, and churches with branches.",
    currency: "NGN",
    priceMonthlyMinor: 12_000_00,
    priceYearlyMinor: 120_000_00,
    limits: { people: 2_000, teamUsers: 30, whatsappMessagesPerMonth: 15_000, smsPerMonth: 5_000, automations: 25, storageMb: 5_000 },
  },
  {
    code: "enterprise",
    name: "Large church",
    description: "For large congregations with many departments and a full pastoral staff.",
    currency: "NGN",
    priceMonthlyMinor: 30_000_00,
    priceYearlyMinor: 300_000_00,
    limits: { people: 10_000, teamUsers: null, whatsappMessagesPerMonth: 60_000, smsPerMonth: 20_000, automations: null, storageMb: 20_000 },
  },
];

export const planByCode = (code: string) => PLANS.find((p) => p.code === code);

export const priceFor = (plan: { priceMonthlyMinor: number; priceYearlyMinor: number }, interval: BillingInterval) =>
  interval === "year" ? plan.priceYearlyMinor : plan.priceMonthlyMinor;

export const LIMIT_LABELS: Record<keyof PlanLimits, string> = {
  people: "People",
  teamUsers: "Team members",
  whatsappMessagesPerMonth: "WhatsApp messages / month",
  smsPerMonth: "SMS / month",
  automations: "Automations",
  storageMb: "Storage (MB)",
};
