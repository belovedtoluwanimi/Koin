import type { BillingInterval } from "./plans";

const DAY = 86_400_000;

/** Adds one billing period (calendar month or year) to a date, keeping the day where possible. */
export function addPeriod(from: Date, interval: BillingInterval, count = 1): Date {
  const d = new Date(from);
  const day = d.getUTCDate();
  if (interval === "year") d.setUTCFullYear(d.getUTCFullYear() + count);
  else d.setUTCMonth(d.getUTCMonth() + count);
  // 31 Jan + 1 month → 28/29 Feb, not 3 Mar.
  if (d.getUTCDate() !== day) d.setUTCDate(0);
  return d;
}

export type CurrentTerm = {
  /** What the church is on now. */
  planCode: string;
  source: string;
  interval: BillingInterval | null;
  currentPeriodEnd: Date | null;
  /** The price they paid for the current period, in minor units. */
  pricePaidMinor: number | null;
};

/**
 * When a payment for `interval` is applied now, until when does the plan run?
 *
 * - Renewing (or paying early for) the same plan and interval adds a period to the current end, so nobody loses paid days.
 * - Paying during a pilot or other free period starts the paid time after the free time ends.
 * - Switching plans starts a new period today, and the value of the unused paid days is turned into extra days on the new plan
 *   (so moving to a cheaper plan gives more days, a dearer one fewer). No refunds or part-charges are needed.
 */
export function newPeriodEnd(now: Date, current: CurrentTerm, next: { planCode: string; interval: BillingInterval; priceMinor: number }): Date {
  const end = current.currentPeriodEnd && current.currentPeriodEnd > now ? current.currentPeriodEnd : null;
  if (!end) return addPeriod(now, next.interval);
  if (current.source === "pilot" || current.source === "manual") return addPeriod(end, next.interval);
  if (current.source !== "paid" || !current.interval || !current.pricePaidMinor) return addPeriod(now, next.interval);
  if (current.planCode === next.planCode && current.interval === next.interval) return addPeriod(end, next.interval);

  const periodStart = addPeriod(end, current.interval, -1);
  const periodDays = Math.max(1, (end.getTime() - periodStart.getTime()) / DAY);
  const unusedValue = ((end.getTime() - now.getTime()) / DAY / periodDays) * current.pricePaidMinor;
  const nextEnd = addPeriod(now, next.interval);
  const nextDays = (nextEnd.getTime() - now.getTime()) / DAY;
  const creditDays = Math.floor(unusedValue / (next.priceMinor / nextDays));
  return new Date(nextEnd.getTime() + creditDays * DAY);
}

/** Paystack's local fee on an amount (1.5% + ₦100, the ₦100 waived under ₦2,500, capped at ₦2,000). For the pricing notes and tests. */
export function paystackFeeMinor(amountMinor: number): number {
  const fee = Math.round(amountMinor * 0.015) + (amountMinor >= 2_500_00 ? 100_00 : 0);
  return Math.min(fee, 2_000_00);
}
