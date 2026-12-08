import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull, lte, ne, or, sql } from "drizzle-orm";
import { addPeriod, newPeriodEnd } from "@/lib/billing";
import { formatMoney } from "@/lib/money";
import { planByCode, PLANS, priceFor, type BillingInterval } from "@/lib/plans";
import { formatDate } from "@/lib/utils";
import type { OrgContext } from "@/server/authz/context";
import { runAsSystem, type Tx } from "@/server/db";
import { organizations, payments, promoCodes, promoRedemptions, subscriptionPlans, subscriptions, users } from "@/server/db/schema";
import { appUrl, sendEmail } from "@/server/email";
import { decryptJson, encryptJson } from "@/server/encryption";
import { env } from "@/server/env";
import { NotFoundError, ValidationError } from "@/server/errors";
import * as paystack from "@/server/integrations/paystack";
import { audit } from "./audit";
import { getPlan, usage } from "./limits";

const DAY = 86_400_000;
/** Days a church keeps its plan after a renewal fails or a free period ends without payment. */
export const GRACE_DAYS = 7;

const newReference = (prefix: string) => `koin_${prefix}_${randomBytes(8).toString("hex")}`;

/* ─────────────────────────── Overview ─────────────────────────── */

export async function billingOverview(ctx: OrgContext) {
  ctx.require("billing.manage");
  return ctx.run(async (tx) => {
    const plan = await getPlan(tx, ctx.orgId);
    const used = await usage(tx, ctx.orgId);
    const [sub] = await tx.select().from(subscriptions).where(eq(subscriptions.organizationId, ctx.orgId));
    const plans = await tx.select().from(subscriptionPlans).orderBy(asc(subscriptionPlans.sortOrder));
    const history = await tx
      .select()
      .from(payments)
      .where(and(eq(payments.organizationId, ctx.orgId), ne(payments.status, "pending")))
      .orderBy(desc(payments.createdAt))
      .limit(24);
    const [promo] = await tx.select().from(promoRedemptions).where(eq(promoRedemptions.organizationId, ctx.orgId));
    // The saved card's authorization never leaves the server.
    const subscription = sub ? { ...sub, encryptedAuthorization: undefined, hasCard: !!sub.encryptedAuthorization } : null;
    return { plan, usage: used, subscription, plans, payments: history, promo: promo ?? null, online: paystack.paystackConfigured(), mode: paystack.paystackMode() };
  });
}

function assertFits(used: Awaited<ReturnType<typeof usage>>, planCode: string) {
  const plan = planByCode(planCode);
  if (!plan) throw new NotFoundError("We couldn't find that plan.");
  for (const [k, max] of Object.entries(plan.limits)) {
    if (max !== null && used[k as keyof typeof used] > max) {
      throw new ValidationError(`You're using more than the ${plan.name} plan allows (${k === "people" ? "people" : k === "teamUsers" ? "team members" : k}). Choose a larger plan.`);
    }
  }
  return plan;
}

/* ─────────────────────────── Checkout ─────────────────────────── */

/** Creates a pending payment and returns Paystack's hosted checkout URL. */
export async function startCheckout(ctx: OrgContext, planCode: string, interval: BillingInterval) {
  ctx.require("billing.manage");
  if (interval !== "month" && interval !== "year") throw new ValidationError("Choose monthly or yearly.");
  if (!paystack.paystackConfigured()) throw new ValidationError("Online payments aren't switched on yet. Contact the KOIN team to upgrade.");
  const { plan, reference, email } = await ctx.run(async (tx) => {
    const plan = assertFits(await usage(tx, ctx.orgId), planCode);
    const amount = priceFor(plan, interval);
    if (amount <= 0) throw new ValidationError("The Free plan doesn't need a payment.");
    const reference = newReference("pay");
    await tx.insert(payments).values({
      organizationId: ctx.orgId,
      reference,
      kind: "checkout",
      planCode: plan.code,
      interval,
      amountMinor: amount,
      currency: plan.currency,
      createdById: ctx.userId,
    });
    const [sub] = await tx.select({ billingEmail: subscriptions.billingEmail }).from(subscriptions).where(eq(subscriptions.organizationId, ctx.orgId));
    return { plan, reference, email: sub?.billingEmail || ctx.user.email };
  });
  const res = await paystack.initializeTransaction({
    email,
    amountMinor: priceFor(plan, interval),
    currency: plan.currency,
    reference,
    callbackUrl: appUrl(`/w/${ctx.org.slug}/admin/billing/return`),
    metadata: { organizationId: ctx.orgId, planCode: plan.code, interval, church: ctx.org.name },
  });
  // The access code opens Paystack's pop-up on KOIN's checkout page; the URL is the full-page fallback.
  return { url: res.authorization_url, accessCode: res.access_code ?? null, reference };
}

export type CheckoutPreview = {
  plan: (typeof PLANS)[number];
  interval: BillingInterval;
  amountMinor: number;
  /** Until when the plan would run if paid now. */
  paidUntil: Date;
  /** What the church is on now. */
  current: { planCode: string; planName: string; source: string; interval: BillingInterval | null; end: Date | null };
  kind: "new" | "renew" | "after_pilot" | "switch";
  email: string;
  /** Set when the church can't move to this plan (it uses more than the plan allows). */
  problem: string | null;
};

/** Everything KOIN's checkout page shows before the church pays. Nothing is created until they press Pay. */
export async function checkoutPreview(ctx: OrgContext, planCode: string, interval: BillingInterval): Promise<CheckoutPreview> {
  ctx.require("billing.manage");
  const plan = planByCode(planCode);
  if (!plan || priceFor(plan, interval) <= 0) throw new NotFoundError("We couldn't find that plan.");
  return ctx.run(async (tx) => {
    let problem: string | null = null;
    try {
      assertFits(await usage(tx, ctx.orgId), planCode);
    } catch (e) {
      problem = e instanceof Error ? e.message : "This plan is too small for your church.";
    }
    const [sub] = await tx.select().from(subscriptions).where(eq(subscriptions.organizationId, ctx.orgId));
    const amountMinor = priceFor(plan, interval);
    const now = new Date();
    const currentEnd = sub?.status === "past_due" ? null : (sub?.currentPeriodEnd ?? null);
    const paidUntil = newPeriodEnd(
      now,
      { planCode: sub?.planCode ?? "free", source: sub?.source ?? "free", interval: sub?.interval ?? null, currentPeriodEnd: currentEnd, pricePaidMinor: sub?.pricePaidMinor ?? null },
      { planCode: plan.code, interval, priceMinor: amountMinor },
    );
    const live = !!currentEnd && currentEnd > now;
    const kind: CheckoutPreview["kind"] = !live || !sub || sub.source === "free"
      ? "new"
      : sub.source === "pilot" || sub.source === "manual"
        ? "after_pilot"
        : sub.planCode === plan.code && sub.interval === interval
          ? "renew"
          : "switch";
    return {
      plan,
      interval,
      amountMinor,
      paidUntil,
      current: { planCode: sub?.planCode ?? "free", planName: planByCode(sub?.planCode ?? "free")?.name ?? "Free", source: sub?.source ?? "free", interval: sub?.interval ?? null, end: currentEnd },
      kind,
      email: sub?.billingEmail || ctx.user.email,
      problem,
    };
  });
}

/** A payment as the church sees it after checkout. */
export async function paymentResult(ctx: OrgContext, reference: string) {
  ctx.require("billing.manage");
  const find = () =>
    ctx.run(async (tx) => {
      const [pay] = await tx.select().from(payments).where(and(eq(payments.reference, reference), eq(payments.organizationId, ctx.orgId)));
      if (!pay) return null;
      const [sub] = await tx.select({ card: subscriptions.card, hasCard: sql<boolean>`${subscriptions.encryptedAuthorization} is not null`, cancelAtPeriodEnd: subscriptions.cancelAtPeriodEnd }).from(subscriptions).where(eq(subscriptions.organizationId, ctx.orgId));
      return { pay, sub: sub ?? null };
    });
  let found = await find();
  if (!found) return null;
  // Still waiting: ask Paystack (the webhook may not have arrived yet).
  if (found.pay.status === "pending") {
    try {
      await confirmCheckout(ctx, reference);
      found = (await find()) ?? found;
    } catch {
      // Paystack unreachable: show it as still being confirmed.
    }
  }
  const { pay, sub } = found;
  return {
    status: pay.status as "pending" | "success" | "failed" | "abandoned",
    reference: pay.reference,
    planCode: pay.planCode,
    planName: planByCode(pay.planCode)?.name ?? pay.planCode,
    interval: pay.interval,
    amountMinor: pay.amountMinor,
    currency: pay.currency,
    paidAt: pay.paidAt,
    periodEnd: pay.periodEnd,
    channel: pay.channel,
    failureReason: pay.failureReason,
    card: sub?.hasCard ? sub.card : null,
  };
}

export type ApplyResult = { status: "paid" | "already" | "failed" | "pending" | "unknown"; organizationId?: string; message?: string };

/**
 * Applies a Paystack transaction to the church's subscription. Idempotent:
 * the callback redirect, the webhook and the renewal job may all report the
 * same payment, and only the first one extends the plan.
 */
export async function applyTransaction(tx: Tx, t: paystack.PaystackTransaction): Promise<ApplyResult> {
  const [pay] = await tx.select().from(payments).where(eq(payments.reference, t.reference)).for("update");
  if (!pay) return { status: "unknown" };
  if (pay.status === "success") return { status: "already", organizationId: pay.organizationId };
  if (t.status !== "success") {
    if (["failed", "abandoned", "reversed"].includes(t.status)) {
      await tx
        .update(payments)
        .set({ status: t.status === "abandoned" ? "abandoned" : "failed", failureReason: t.gateway_response ?? t.status, channel: t.channel ?? null })
        .where(eq(payments.id, pay.id));
      return { status: "failed", organizationId: pay.organizationId, message: t.gateway_response ?? undefined };
    }
    return { status: "pending", organizationId: pay.organizationId };
  }
  // Never trust an amount we didn't ask for.
  if (t.amount !== pay.amountMinor || t.currency !== pay.currency) {
    await tx.update(payments).set({ status: "failed", failureReason: `Amount mismatch: got ${t.currency} ${t.amount}` }).where(eq(payments.id, pay.id));
    return { status: "failed", organizationId: pay.organizationId, message: "The amount paid didn't match the plan price." };
  }

  const [sub] = await tx.select().from(subscriptions).where(eq(subscriptions.organizationId, pay.organizationId)).for("update");
  const now = new Date();
  const periodEnd = newPeriodEnd(
    now,
    {
      planCode: sub?.planCode ?? "free",
      source: sub?.source ?? "free",
      interval: sub?.interval ?? null,
      currentPeriodEnd: sub?.status === "past_due" ? null : (sub?.currentPeriodEnd ?? null),
      pricePaidMinor: sub?.pricePaidMinor ?? null,
    },
    { planCode: pay.planCode, interval: pay.interval, priceMinor: pay.amountMinor },
  );
  const auth = t.authorization;
  const card =
    auth?.reusable && (auth.channel ?? t.channel) === "card"
      ? {
          encryptedAuthorization: encryptJson({ code: auth.authorization_code, email: t.customer?.email ?? null }),
          card: { brand: (auth.brand ?? auth.card_type ?? "card").trim(), last4: auth.last4, expMonth: auth.exp_month, expYear: auth.exp_year, bank: auth.bank ?? null },
        }
      : {};
  await tx
    .update(subscriptions)
    .set({
      planCode: pay.planCode,
      status: "active",
      source: "paid",
      interval: pay.interval,
      pricePaidMinor: pay.amountMinor,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: false,
      pastDueSince: null,
      reminderStage: null,
      billingEmail: sub?.billingEmail ?? t.customer?.email ?? null,
      ...card,
      updatedAt: now,
    })
    .where(eq(subscriptions.organizationId, pay.organizationId));
  await tx
    .update(payments)
    .set({ status: "success", channel: t.channel ?? null, paidAt: t.paid_at ? new Date(t.paid_at) : now, periodEnd, failureReason: null, updatedAt: now })
    .where(eq(payments.id, pay.id));
  const plan = planByCode(pay.planCode);
  await audit(
    tx,
    { orgId: pay.organizationId, userId: pay.createdById },
    {
      action: "billing.paid",
      summary: `Paid ${formatMoney(pay.amountMinor, pay.currency)} for ${plan?.name ?? pay.planCode} (${pay.interval === "year" ? "yearly" : "monthly"}), until ${formatDate(periodEnd)}`,
      resourceType: "payment",
      resourceId: pay.id,
    },
  );
  return { status: "paid", organizationId: pay.organizationId };
}

/** The church is back from Paystack's checkout: check the payment with Paystack and apply it. */
export async function confirmCheckout(ctx: OrgContext, reference: string): Promise<ApplyResult> {
  ctx.require("billing.manage");
  const [pay] = await ctx.run((tx) => tx.select({ id: payments.id }).from(payments).where(and(eq(payments.reference, reference), eq(payments.organizationId, ctx.orgId))));
  if (!pay) return { status: "unknown" };
  const t = await paystack.verifyTransaction(reference);
  return runAsSystem((tx) => applyTransaction(tx, t));
}

/** charge.success webhooks (and anything else Paystack sends us). */
export async function handlePaystackEvent(event: { event?: string; data?: paystack.PaystackTransaction }) {
  if (event.event !== "charge.success" || !event.data?.reference) return { status: "ignored" as const };
  return runAsSystem((tx) => applyTransaction(tx, event.data!));
}

/* ─────────────────────────── Managing the plan ─────────────────────────── */

export async function setAutoRenew(ctx: OrgContext, renew: boolean) {
  ctx.require("billing.manage");
  await ctx.run(async (tx) => {
    await tx.update(subscriptions).set({ cancelAtPeriodEnd: !renew, updatedAt: new Date() }).where(eq(subscriptions.organizationId, ctx.orgId));
    await audit(tx, ctx, { action: "billing.renewal", summary: renew ? "Turned automatic renewal back on" : "Turned off automatic renewal", resourceType: "subscription" });
  });
}

export async function removeCard(ctx: OrgContext) {
  ctx.require("billing.manage");
  await ctx.run(async (tx) => {
    await tx.update(subscriptions).set({ encryptedAuthorization: null, card: null, updatedAt: new Date() }).where(eq(subscriptions.organizationId, ctx.orgId));
    await audit(tx, ctx, { action: "billing.card_removed", summary: "Removed the saved card", resourceType: "subscription" });
  });
}

/**
 * Move to Free. With paid time left, the church keeps its plan until the
 * period ends (renewal is switched off); otherwise it changes now.
 */
export async function switchToFree(ctx: OrgContext): Promise<"now" | "at_period_end"> {
  ctx.require("billing.manage");
  return ctx.run(async (tx) => {
    const [sub] = await tx.select().from(subscriptions).where(eq(subscriptions.organizationId, ctx.orgId)).for("update");
    if (sub && sub.planCode !== "free" && sub.status === "active" && sub.currentPeriodEnd && sub.currentPeriodEnd > new Date() && sub.source !== "free") {
      await tx.update(subscriptions).set({ cancelAtPeriodEnd: true, updatedAt: new Date() }).where(eq(subscriptions.organizationId, ctx.orgId));
      await audit(tx, ctx, { action: "billing.plan_changed", summary: `Will move to Free on ${formatDate(sub.currentPeriodEnd)}`, resourceType: "subscription" });
      return "at_period_end";
    }
    assertFits(await usage(tx, ctx.orgId), "free");
    await downgradeToFree(tx, ctx.orgId);
    await audit(tx, ctx, { action: "billing.plan_changed", summary: "Changed plan to Free", resourceType: "subscription" });
    return "now";
  });
}

async function downgradeToFree(tx: Tx, orgId: string) {
  await tx
    .update(subscriptions)
    .set({ planCode: "free", status: "active", source: "free", interval: null, pricePaidMinor: null, currentPeriodEnd: null, cancelAtPeriodEnd: false, pastDueSince: null, reminderStage: null, updatedAt: new Date() })
    .where(eq(subscriptions.organizationId, orgId));
}

/* ─────────────────────────── Renewals (daily cron) ─────────────────────────── */

async function billingContact(tx: Tx, orgId: string) {
  const [row] = await tx
    .select({ name: organizations.name, slug: organizations.slug, billingEmail: subscriptions.billingEmail, adminEmail: users.email, adminName: users.name })
    .from(organizations)
    .innerJoin(subscriptions, eq(subscriptions.organizationId, organizations.id))
    .leftJoin(users, eq(users.id, organizations.primaryAdminId))
    .where(eq(organizations.id, orgId));
  return row ? { ...row, email: row.billingEmail || row.adminEmail } : null;
}

async function emailChurch(tx: Tx, orgId: string, subject: string, body: (c: { name: string; link: string }) => string) {
  const c = await billingContact(tx, orgId);
  if (!c?.email) return;
  const link = appUrl(`/w/${c.slug}/admin/billing`);
  await sendEmail({ to: c.email, subject, text: `Hello,\n\n${body({ name: c.name, link })}\n\n— The KOIN team` }).catch(() => {});
}

/**
 * Runs once a day: sends reminders before a plan ends, renews saved cards,
 * and moves churches to Free when a plan has ended (after a grace period).
 * Every step is safe to repeat.
 */
export async function runBillingCycle(now = new Date()) {
  const result = { reminded: 0, renewed: 0, renewalFailed: 0, pastDue: 0, downgraded: 0 };
  const due = await runAsSystem((tx) =>
    tx
      .select()
      .from(subscriptions)
      .where(and(ne(subscriptions.planCode, "free"), lte(subscriptions.currentPeriodEnd, new Date(now.getTime() + 30 * DAY)))),
  );

  // Churches closed for deletion (and the demo church) get no reminders or charges.
  const closed = new Set(
    (await runAsSystem((tx) => tx.select({ id: organizations.id }).from(organizations).where(or(isNotNull(organizations.deletionScheduledFor), isNotNull(organizations.deletedAt), eq(organizations.isDemo, true))))).map((o) => o.id),
  );
  for (const sub of due) {
    if (closed.has(sub.organizationId)) continue;
    const end = sub.currentPeriodEnd!;
    const plan = planByCode(sub.planCode);
    const daysLeft = Math.ceil((end.getTime() - now.getTime()) / DAY);
    const willAutoRenew = sub.source === "paid" && !!sub.encryptedAuthorization && !sub.cancelAtPeriodEnd;

    // 1 · Reminders (only where nothing will happen automatically).
    if (daysLeft > 0 && !willAutoRenew) {
      const stage = daysLeft <= 1 ? "day" : daysLeft <= 7 ? "week" : sub.source === "pilot" ? "month" : null;
      const order = ["month", "week", "day"];
      if (stage && order.indexOf(stage) > order.indexOf(sub.reminderStage ?? "")) {
        await runAsSystem(async (tx) => {
          await tx.update(subscriptions).set({ reminderStage: stage }).where(eq(subscriptions.organizationId, sub.organizationId));
          const what = sub.source === "pilot" ? "free pilot year" : `${plan?.name ?? ""} plan`;
          await emailChurch(tx, sub.organizationId, `Your KOIN ${sub.source === "pilot" ? "pilot" : "plan"} ends on ${formatDate(end)}`, (c) =>
            sub.cancelAtPeriodEnd
              ? `${c.name}'s ${what} ends on ${formatDate(end)}, and KOIN will then move you to the Free plan. Your information stays safe.\n\nChanged your mind? Choose a plan here: ${c.link}`
              : `${c.name}'s ${what} ends on ${formatDate(end)}. To keep everything running without a break, choose a plan and pay by card, bank transfer or USSD:\n${c.link}\n\nIf you don't, KOIN will keep working for ${GRACE_DAYS} more days and then move to the Free plan. Nothing is deleted.`,
          );
        });
        result.reminded++;
      }
      continue;
    }
    if (end > now) continue;

    // 2 · The period has ended.
    if (sub.cancelAtPeriodEnd) {
      await runAsSystem(async (tx) => {
        await downgradeToFree(tx, sub.organizationId);
        await audit(tx, { orgId: sub.organizationId, userId: null }, { action: "billing.plan_changed", summary: "Moved to Free at the end of the paid period", resourceType: "subscription" });
      });
      result.downgraded++;
      continue;
    }

    if (willAutoRenew && sub.interval && plan) {
      const ok = await renewWithCard(sub.organizationId, plan.code, sub.interval, sub.encryptedAuthorization!, now);
      if (ok) {
        result.renewed++;
        continue;
      }
      result.renewalFailed++;
    }

    // 3 · Not renewed: grace period, then Free.
    const since = sub.pastDueSince ?? now;
    if (!sub.pastDueSince) {
      await runAsSystem(async (tx) => {
        await tx.update(subscriptions).set({ status: "past_due", pastDueSince: now }).where(eq(subscriptions.organizationId, sub.organizationId));
        await emailChurch(tx, sub.organizationId, "Your KOIN plan needs renewing", (c) =>
          `${c.name}'s ${sub.source === "pilot" ? "free pilot year" : `${plan?.name ?? ""} plan`} has ended${willAutoRenew ? " and we couldn't charge the saved card" : ""}. Renew here to keep everything running:\n${c.link}\n\nKOIN keeps working for ${GRACE_DAYS} days; after that the church moves to the Free plan. Nothing is deleted.`,
        );
      });
      result.pastDue++;
    } else if (now.getTime() - since.getTime() >= GRACE_DAYS * DAY) {
      await runAsSystem(async (tx) => {
        await downgradeToFree(tx, sub.organizationId);
        await audit(tx, { orgId: sub.organizationId, userId: null }, { action: "billing.plan_changed", summary: "Moved to Free after the plan wasn't renewed", resourceType: "subscription" });
        await emailChurch(tx, sub.organizationId, "KOIN has moved to the Free plan", (c) =>
          `${c.name} is now on KOIN's Free plan. Everything you've recorded is still there. You can upgrade again at any time:\n${c.link}`,
        );
      });
      result.downgraded++;
    }
  }
  return result;
}

/** Charges the saved card for the next period. One attempt per church per day. */
async function renewWithCard(orgId: string, planCode: string, interval: BillingInterval, encrypted: string, now: Date) {
  const plan = planByCode(planCode)!;
  const amount = priceFor(plan, interval);
  const reference = `koin_ren_${orgId.slice(0, 8)}_${now.toISOString().slice(0, 10).replace(/-/g, "")}`;
  const created = await runAsSystem(async (tx) => {
    const [row] = await tx
      .insert(payments)
      .values({ organizationId: orgId, reference, kind: "renewal", planCode, interval, amountMinor: amount, currency: plan.currency })
      .onConflictDoNothing()
      .returning({ id: payments.id });
    return !!row;
  });
  if (!created) return false;
  const { code, email } = decryptJson<{ code: string; email: string | null }>(encrypted);
  const contact = await runAsSystem((tx) => billingContact(tx, orgId));
  try {
    const t = await paystack.chargeAuthorization({
      email: email ?? contact?.email ?? "",
      amountMinor: amount,
      currency: plan.currency,
      authorizationCode: code,
      reference,
      metadata: { organizationId: orgId, planCode, interval, renewal: true },
    });
    const r = await runAsSystem((tx) => applyTransaction(tx, t));
    return r.status === "paid" || r.status === "already";
  } catch (e) {
    await runAsSystem((tx) =>
      tx
        .update(payments)
        .set({ status: "failed", failureReason: e instanceof Error ? e.message.slice(0, 200) : "Charge failed" })
        .where(and(eq(payments.reference, reference), eq(payments.status, "pending"))),
    );
    return false;
  }
}

/* ─────────────────────────── Pilot links ─────────────────────────── */

const isPlatformAdmin = (email: string) =>
  (env().PLATFORM_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase());

export function requirePlatformAdmin(user: { email: string; emailVerified: boolean } | null) {
  if (!user || !user.emailVerified || !isPlatformAdmin(user.email)) throw new NotFoundError();
}
export const canManagePilots = (user: { email: string; emailVerified: boolean } | null) => !!user && user.emailVerified && isPlatformAdmin(user.email);

/** Readable, hard-to-guess codes: no 0/O or 1/I. */
function promoCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  return `PILOT-${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("")}`;
}

export async function createPromo(userId: string, input: { label: string; planCode: string; freeMonths: number; maxRedemptions: number; expiresAt?: Date | null }) {
  const label = input.label.trim();
  if (label.length < 2) throw new ValidationError("Say who the link is for, e.g. the church's name.");
  if (!planByCode(input.planCode) || input.planCode === "free") throw new ValidationError("Choose a paid plan.");
  if (!(input.freeMonths >= 1 && input.freeMonths <= 36)) throw new ValidationError("Free months must be between 1 and 36.");
  if (!(input.maxRedemptions >= 1 && input.maxRedemptions <= 100)) throw new ValidationError("A link can be used by 1 to 100 churches.");
  return runAsSystem(async (tx) => {
    const [row] = await tx
      .insert(promoCodes)
      .values({ code: promoCode(), label, planCode: input.planCode, freeMonths: input.freeMonths, maxRedemptions: input.maxRedemptions, expiresAt: input.expiresAt ?? null, createdById: userId })
      .returning();
    return row!;
  });
}

export async function revokePromo(code: string) {
  await runAsSystem((tx) => tx.update(promoCodes).set({ revokedAt: new Date() }).where(eq(promoCodes.code, code)));
}

export async function listPromos() {
  return runAsSystem(async (tx) => {
    const codes = await tx.select().from(promoCodes).orderBy(desc(promoCodes.createdAt));
    const used = codes.length
      ? await tx
          .select({ code: promoRedemptions.code, church: organizations.name, slug: organizations.slug, freeUntil: promoRedemptions.freeUntil, at: promoRedemptions.createdAt })
          .from(promoRedemptions)
          .innerJoin(organizations, eq(organizations.id, promoRedemptions.organizationId))
          .where(inArray(promoRedemptions.code, codes.map((c) => c.code)))
      : [];
    return codes.map((c) => ({ ...c, link: appUrl(`/join/${c.code}`), churches: used.filter((u) => u.code === c.code) }));
  });
}

type PromoCheck = { ok: true; promo: typeof promoCodes.$inferSelect; planName: string } | { ok: false; reason: string };

function checkPromo(p: typeof promoCodes.$inferSelect | undefined): PromoCheck {
  if (!p || p.revokedAt) return { ok: false, reason: "This link isn't valid. Please check it with the person who sent it." };
  if (p.expiresAt && p.expiresAt < new Date()) return { ok: false, reason: "This link has expired. Ask the KOIN team for a new one." };
  if (p.redemptionCount >= p.maxRedemptions) return { ok: false, reason: "This link has already been used. Ask the KOIN team for a new one." };
  return { ok: true, promo: p, planName: planByCode(p.planCode)?.name ?? p.planCode };
}

export async function lookupPromo(code: string): Promise<PromoCheck> {
  if (!/^[A-Z0-9-]{4,40}$/.test(code)) return checkPromo(undefined);
  const [p] = await runAsSystem((tx) => tx.select().from(promoCodes).where(eq(promoCodes.code, code)));
  return checkPromo(p);
}

/**
 * Gives a church the link's plan free for its months. A church can use one
 * link, ever; paid time already bought is kept and the free time added after.
 */
export async function redeemPromo(orgId: string, code: string, userId: string) {
  return runAsSystem(async (tx) => {
    const [p] = await tx.select().from(promoCodes).where(eq(promoCodes.code, code)).for("update");
    const check = checkPromo(p);
    if (!check.ok) throw new ValidationError(check.reason);
    const [already] = await tx.select({ id: promoRedemptions.id }).from(promoRedemptions).where(eq(promoRedemptions.organizationId, orgId));
    if (already) throw new ValidationError("This church has already used a pilot link.");
    const [sub] = await tx.select().from(subscriptions).where(eq(subscriptions.organizationId, orgId)).for("update");
    const now = new Date();
    const paidEnd = sub?.source === "paid" && sub.status === "active" && sub.currentPeriodEnd && sub.currentPeriodEnd > now ? sub.currentPeriodEnd : now;
    const freeUntil = addPeriod(paidEnd, "month", p!.freeMonths);
    await tx.insert(promoRedemptions).values({ organizationId: orgId, code, redeemedById: userId, freeUntil });
    await tx.update(promoCodes).set({ redemptionCount: sql`${promoCodes.redemptionCount} + 1` }).where(eq(promoCodes.code, code));
    await tx
      .update(subscriptions)
      .set({
        planCode: p!.planCode,
        status: "trialing",
        source: "pilot",
        promoCode: code,
        interval: null,
        pricePaidMinor: null,
        currentPeriodEnd: freeUntil,
        cancelAtPeriodEnd: false,
        pastDueSince: null,
        reminderStage: null,
        updatedAt: now,
      })
      .where(eq(subscriptions.organizationId, orgId));
    await audit(tx, { orgId, userId }, { action: "billing.pilot", summary: `Joined the KOIN pilot: ${check.ok ? check.planName : ""} free until ${formatDate(freeUntil)}`, resourceType: "subscription" });
    return { freeUntil, planName: check.ok ? check.planName : "" };
  });
}

/** Churches the signed-in user can apply a pilot link to (they manage billing there and haven't used one). */
export async function churchesForPromo(userId: string) {
  return runAsSystem(async (tx) => {
    const rows = await tx.execute<{ id: string; name: string; slug: string }>(sql`
      select o.id, o.name, o.slug from organization_memberships m
      join organizations o on o.id = m.organization_id
      join roles r on r.id = m.role_id
      where m.user_id = ${userId} and m.status = 'active' and o.deleted_at is null
        and (r.is_owner or exists (select 1 from role_permissions rp where rp.role_id = r.id and rp.permission_key = 'billing.manage'))
        and not exists (select 1 from promo_redemptions pr where pr.organization_id = o.id)
      order by o.name`);
    return [...rows];
  });
}

export const PAID_PLANS = PLANS.filter((p) => p.priceMonthlyMinor > 0);
