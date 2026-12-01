import type { PlanLimits } from "@/server/db/schema";

export type PlanCode = "free" | "starter" | "growth" | "enterprise";

/** Subscription plans. Limits are enforced server-side by assertWithinLimit(). `null` = unlimited. */
export const PLANS: { code: PlanCode; name: string; description: string; priceMonthlyCents: number | null; limits: PlanLimits }[] = [
  {
    code: "free",
    name: "Free",
    description: "For church plants getting started with intentional follow-up.",
    priceMonthlyCents: 0,
    limits: { people: 250, teamUsers: 3, whatsappMessagesPerMonth: 100, automations: 1, storageMb: 50 },
  },
  {
    code: "starter",
    name: "Starter",
    description: "For small churches building a care and follow-up rhythm.",
    priceMonthlyCents: 2900,
    limits: { people: 1000, teamUsers: 10, whatsappMessagesPerMonth: 1000, automations: 5, storageMb: 500 },
  },
  {
    code: "growth",
    name: "Growth",
    description: "For growing churches with multiple ministries and teams.",
    priceMonthlyCents: 9900,
    limits: { people: 10000, teamUsers: 50, whatsappMessagesPerMonth: 10000, automations: 25, storageMb: 5000 },
  },
  {
    code: "enterprise",
    name: "Enterprise",
    description: "For large churches, networks and denominations.",
    priceMonthlyCents: null,
    limits: { people: null, teamUsers: null, whatsappMessagesPerMonth: null, automations: null, storageMb: null },
  },
];

export const LIMIT_LABELS: Record<keyof PlanLimits, string> = {
  people: "People",
  teamUsers: "Team members",
  whatsappMessagesPerMonth: "WhatsApp messages / month",
  automations: "Automations",
  storageMb: "Storage (MB)",
};
