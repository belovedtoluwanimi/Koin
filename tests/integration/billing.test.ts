import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { addPeriod, newPeriodEnd, paystackFeeMinor } from "@/lib/billing";
import { runAsSystem } from "@/server/db";
import { payments, promoCodes, subscriptions } from "@/server/db/schema";
import { ValidationError } from "@/server/errors";
import { applyTransaction, createPromo, redeemPromo, runBillingCycle, switchToFree } from "@/server/services/billing";
import { makeChurch, makeUser, type TestChurch } from "../support/factory";

const DAY = 86_400_000;
const d = (s: string) => new Date(`${s}T12:00:00Z`);

describe("billing periods and plan changes", () => {
  it("adds calendar months and years, clamping to the end of short months", () => {
    expect(addPeriod(d("2026-01-31"), "month").toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(addPeriod(d("2026-03-15"), "month").toISOString().slice(0, 10)).toBe("2026-04-15");
    expect(addPeriod(d("2028-02-29"), "year").toISOString().slice(0, 10)).toBe("2029-02-28");
    expect(addPeriod(d("2026-05-10"), "month", -1).toISOString().slice(0, 10)).toBe("2026-04-10");
  });

  it("renewing early adds a full period after the current one", () => {
    const end = newPeriodEnd(d("2026-06-20"), { planCode: "starter", source: "paid", interval: "month", currentPeriodEnd: d("2026-07-01"), pricePaidMinor: 450000 }, { planCode: "starter", interval: "month", priceMinor: 450000 });
    expect(end.toISOString().slice(0, 10)).toBe("2026-08-01");
  });

  it("paying during a pilot starts the paid time after the free time", () => {
    const end = newPeriodEnd(d("2026-06-01"), { planCode: "enterprise", source: "pilot", interval: null, currentPeriodEnd: d("2027-01-01"), pricePaidMinor: null }, { planCode: "growth", interval: "year", priceMinor: 12000000 });
    expect(end.toISOString().slice(0, 10)).toBe("2028-01-01");
  });

  it("switching plans credits unused paid days as extra days on the new plan", () => {
    // Half of a ₦12,000 month left (₦6,000) → on ₦4,500/month Starter that's ~40 extra days.
    const now = d("2026-06-16");
    const current = { planCode: "growth", source: "paid", interval: "month" as const, currentPeriodEnd: d("2026-07-01"), pricePaidMinor: 1200000 };
    const down = newPeriodEnd(now, current, { planCode: "starter", interval: "month", priceMinor: 450000 });
    expect(Math.round((down.getTime() - addPeriod(now, "month").getTime()) / DAY)).toBeGreaterThanOrEqual(38);
    const up = newPeriodEnd(now, { ...current, planCode: "starter", pricePaidMinor: 450000 }, { planCode: "enterprise", interval: "month", priceMinor: 3000000 });
    const extra = Math.round((up.getTime() - addPeriod(now, "month").getTime()) / DAY);
    expect(extra).toBeGreaterThanOrEqual(1);
    expect(extra).toBeLessThanOrEqual(3);
  });

  it("works out Paystack's local fee", () => {
    expect(paystackFeeMinor(200000)).toBe(3000); // ₦2,000 → 1.5%, no ₦100
    expect(paystackFeeMinor(450000)).toBe(16750); // ₦4,500 → ₦67.50 + ₦100
    expect(paystackFeeMinor(30000000)).toBe(200000); // capped at ₦2,000
  });
});

describe("payments, pilots and renewals", () => {
  let C: TestChurch;
  beforeAll(async () => {
    C = await makeChurch("Billing");
  });

  const sub = async (orgId = C.orgId) => (await runAsSystem((tx) => tx.select().from(subscriptions).where(eq(subscriptions.organizationId, orgId))))[0]!;
  const pending = async (reference: string, amount = 450000) =>
    runAsSystem((tx) => tx.insert(payments).values({ organizationId: C.orgId, reference, kind: "checkout", planCode: "starter", interval: "month", amountMinor: amount, currency: "NGN" }));
  const paid = (reference: string, amount = 450000) => ({
    reference,
    status: "success",
    amount,
    currency: "NGN",
    channel: "card",
    paid_at: new Date().toISOString(),
    authorization: { authorization_code: "AUTH_test", reusable: true, last4: "4081", exp_month: "12", exp_year: "2030", brand: "visa", channel: "card" },
    customer: { email: "treasurer@example.test" },
  });

  it("applies a payment once, however many times Paystack reports it, and saves the card", async () => {
    await pending("t_once");
    expect((await runAsSystem((tx) => applyTransaction(tx, paid("t_once")))).status).toBe("paid");
    const first = await sub();
    expect(first).toMatchObject({ planCode: "starter", status: "active", source: "paid", interval: "month", card: { last4: "4081" } });
    expect(first.encryptedAuthorization).toBeTruthy();
    expect(first.encryptedAuthorization).not.toContain("AUTH_test");
    expect((await runAsSystem((tx) => applyTransaction(tx, paid("t_once")))).status).toBe("already");
    expect((await sub()).currentPeriodEnd).toEqual(first.currentPeriodEnd);
  });

  it("refuses a payment for the wrong amount", async () => {
    await pending("t_short");
    const r = await runAsSystem((tx) => applyTransaction(tx, paid("t_short", 100)));
    expect(r.status).toBe("failed");
    const [p] = await runAsSystem((tx) => tx.select().from(payments).where(eq(payments.reference, "t_short")));
    expect(p!.status).toBe("failed");
  });

  it("switching to Free with paid time left waits for the period to end", async () => {
    expect(await switchToFree(C.owner)).toBe("at_period_end");
    expect((await sub()).cancelAtPeriodEnd).toBe(true);
    // The day after the period ends, the daily job moves the church to Free.
    const end = (await sub()).currentPeriodEnd!;
    await runBillingCycle(new Date(end.getTime() + DAY));
    expect(await sub()).toMatchObject({ planCode: "free", source: "free", status: "active", currentPeriodEnd: null });
  });

  it("a pilot link gives one church a free year, once", async () => {
    const staff = await makeUser("Grove Staff");
    const promo = await createPromo(staff.id, { label: "Hope Chapel", planCode: "enterprise", freeMonths: 12, maxRedemptions: 1 });
    const P = await makeChurch("Pilot");
    const { freeUntil } = await redeemPromo(P.orgId, promo.code, P.owner.userId);
    const days = (freeUntil.getTime() - Date.now()) / DAY;
    expect(days).toBeGreaterThan(360);
    expect(days).toBeLessThan(367);
    expect(await sub(P.orgId)).toMatchObject({ planCode: "enterprise", status: "trialing", source: "pilot", promoCode: promo.code });

    const Other = await makeChurch("Other");
    await expect(redeemPromo(Other.orgId, promo.code, Other.owner.userId)).rejects.toBeInstanceOf(ValidationError);
    const two = await createPromo(staff.id, { label: "Second", planCode: "growth", freeMonths: 6, maxRedemptions: 5 });
    await expect(redeemPromo(P.orgId, two.code, P.owner.userId)).rejects.toThrow(/already used a pilot/);
    const [row] = await runAsSystem((tx) => tx.select().from(promoCodes).where(eq(promoCodes.code, promo.code)));
    expect(row!.redemptionCount).toBe(1);

    // When the year ends without payment: reminders, a grace week, then Free — nothing deleted.
    await runBillingCycle(new Date(freeUntil.getTime() - 20 * DAY));
    expect((await sub(P.orgId)).reminderStage).toBe("month");
    await runBillingCycle(new Date(freeUntil.getTime() + DAY));
    expect(await sub(P.orgId)).toMatchObject({ status: "past_due", planCode: "enterprise" });
    await runBillingCycle(new Date(freeUntil.getTime() + 3 * DAY));
    expect((await sub(P.orgId)).planCode).toBe("enterprise");
    await runBillingCycle(new Date(freeUntil.getTime() + 9 * DAY));
    expect(await sub(P.orgId)).toMatchObject({ planCode: "free", status: "active" });
  });
});
