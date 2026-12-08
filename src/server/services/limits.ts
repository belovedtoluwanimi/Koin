import "server-only";
import { and, count, eq, gte, isNull, ne } from "drizzle-orm";
import { LIMIT_LABELS } from "@/lib/plans";
import type { Tx } from "@/server/db";
import {
  automations,
  files,
  invitations,
  messages,
  organizationMemberships,
  people,
  subscriptionPlans,
  subscriptions,
  type PlanLimits,
} from "@/server/db/schema";
import { LimitError } from "@/server/errors";
import { sql } from "drizzle-orm";

export async function getPlan(tx: Tx, orgId: string) {
  const [row] = await tx
    .select({ code: subscriptionPlans.code, name: subscriptionPlans.name, limits: subscriptionPlans.limits, status: subscriptions.status })
    .from(subscriptions)
    .innerJoin(subscriptionPlans, eq(subscriptionPlans.code, subscriptions.planCode))
    .where(eq(subscriptions.organizationId, orgId))
    .limit(1);
  return row;
}

export async function usage(tx: Tx, orgId: string): Promise<Record<keyof PlanLimits, number>> {
  const sent = (channel: "whatsapp" | "sms") =>
    tx
      .select({ n: count() })
      .from(messages)
      .where(
        and(
          eq(messages.organizationId, orgId),
          eq(messages.channel, channel),
          eq(messages.direction, "outbound"),
          gte(messages.createdAt, monthStart),
          ne(messages.status, "not_sent"),
        ),
      );
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const [[p], [m], [i], [w], [a], [s], [t]] = await Promise.all([
    tx.select({ n: count() }).from(people).where(and(eq(people.organizationId, orgId), isNull(people.deletedAt))),
    tx
      .select({ n: count() })
      .from(organizationMemberships)
      .where(and(eq(organizationMemberships.organizationId, orgId), ne(organizationMemberships.status, "removed"))),
    tx
      .select({ n: count() })
      .from(invitations)
      .where(
        and(
          eq(invitations.organizationId, orgId),
          isNull(invitations.acceptedAt),
          isNull(invitations.revokedAt),
          gte(invitations.expiresAt, new Date()),
        ),
      ),
    sent("whatsapp"),
    // Only automations that are switched on count towards the plan.
    tx.select({ n: count() }).from(automations).where(and(eq(automations.organizationId, orgId), eq(automations.isEnabled, true))),
    tx.select({ n: sql<number>`coalesce(sum(${files.sizeBytes}), 0)::int` }).from(files).where(eq(files.organizationId, orgId)),
    sent("sms"),
  ]);
  return {
    people: p?.n ?? 0,
    teamUsers: (m?.n ?? 0) + (i?.n ?? 0),
    whatsappMessagesPerMonth: w?.n ?? 0,
    smsPerMonth: t?.n ?? 0,
    automations: a?.n ?? 0,
    storageMb: Math.ceil((s?.n ?? 0) / (1024 * 1024)),
  };
}

/** Throws a friendly LimitError when adding `adding` more would exceed the plan. */
export async function assertWithinLimit(tx: Tx, orgId: string, limit: keyof PlanLimits, adding = 1) {
  const plan = await getPlan(tx, orgId);
  const max = plan?.limits[limit];
  if (max === null || max === undefined) return;
  if (max === 0) throw new LimitError(`${LIMIT_LABELS[limit]} isn't included in your ${plan?.name ?? "current"} plan. Upgrade in Billing to use it.`);
  const used = (await usage(tx, orgId))[limit];
  if (used + adding > max) {
    throw new LimitError(
      `Your ${plan?.name ?? "current"} plan includes ${max.toLocaleString()} ${LIMIT_LABELS[limit].toLowerCase()}. Upgrade your plan in Billing to add more.`,
    );
  }
}
