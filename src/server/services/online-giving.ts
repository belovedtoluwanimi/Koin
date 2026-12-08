import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { formatMoney, parseAmount } from "@/lib/money";
import { systemCtx, type Ctx } from "@/server/authz/context";
import { runInTenant, type Tx } from "@/server/db";
import { donations, funds, integrations, onlineGifts, organizations, people } from "@/server/db/schema";
import { appUrl, sendEmail } from "@/server/email";
import { decryptJson, encryptJson } from "@/server/encryption";
import { NotFoundError, ValidationError } from "@/server/errors";
import { checkSecretKey, initializeTransaction, validWebhookSignature, verifyTransaction, type PaystackTransaction } from "@/server/integrations/paystack";
import { audit } from "./audit";
import { churchCalendar } from "./calendar";
import { getPlan } from "./limits";

/**
 * Online giving through the church's OWN Paystack account. The giver pays on Paystack and the money
 * settles straight to the church; KOIN never holds it. A gift is recorded only after KOIN has checked
 * it with Paystack (from the return page or the church's webhook, whichever comes first, never twice).
 */

type GivingConfig = { secretKey: string };

/** The smallest and largest single online gift, in naira (Paystack's own minimum is lower). */
export const MIN_GIFT = 100;
export const MAX_GIFT = 10_000_000;
const PLANS_WITHOUT_GIVING = new Set(["free", "starter"]);

export const planAllowsGiving = async (tx: Tx, orgId: string) => {
  const plan = await getPlan(tx, orgId);
  return { allowed: !!plan && !PLANS_WITHOUT_GIVING.has(plan.code), planName: plan?.name ?? "current" };
};

export async function loadConfig(tx: Tx, orgId: string) {
  const [row] = await tx
    .select()
    .from(integrations)
    .where(and(eq(integrations.organizationId, orgId), eq(integrations.provider, "paystack")))
    .limit(1);
  if (!row || row.status !== "connected" || !row.encryptedConfig) return null;
  return { row, config: decryptJson<GivingConfig>(row.encryptedConfig) };
}

/* ─────────────────────────── Connecting ─────────────────────────── */

const keyInput = z
  .string()
  .trim()
  .regex(/^sk_(live|test)_[A-Za-z0-9]{10,}$/, "Paste the secret key from Paystack (it starts with sk_live_ or sk_test_)");

export async function connectGiving(ctx: Ctx, raw: { secretKey: string }) {
  ctx.require("integrations.manage");
  const secretKey = keyInput.parse(raw.secretKey);
  const { allowed, planName } = await ctx.run((tx) => planAllowsGiving(tx, ctx.orgId));
  if (!allowed) throw new ValidationError(`Online giving isn't included in the ${planName} plan. It comes with Growth and above: see Billing.`);
  const check = await checkSecretKey(secretKey);
  if (!check.ok) throw new ValidationError(check.reason);
  const mode = secretKey.startsWith("sk_live_") ? "live" : "test";
  await ctx.run(async (tx) => {
    const values = {
      organizationId: ctx.orgId,
      provider: "paystack" as const,
      status: "connected" as const,
      encryptedConfig: encryptJson({ secretKey } satisfies GivingConfig),
      displayInfo: { provider: "Paystack", mode, key: `${secretKey.slice(0, 8)}…${secretKey.slice(-4)}`, ...(check.balance ? { balance: check.balance } : {}) },
      connectedById: ctx.userId,
    };
    await tx
      .insert(integrations)
      .values(values)
      .onConflictDoUpdate({ target: [integrations.organizationId, integrations.provider], set: values });
    await audit(tx, ctx, { action: "integration.connected", summary: `Connected Paystack for online giving (${mode} mode)`, resourceType: "integration" });
  });
  return mode;
}

/** What the Integrations page shows about online giving. */
export async function givingIntegrationStatus(ctx: Ctx) {
  ctx.require("integrations.manage");
  return ctx.run(async (tx) => {
    const [row] = await tx
      .select({ status: integrations.status, displayInfo: integrations.displayInfo })
      .from(integrations)
      .where(and(eq(integrations.organizationId, ctx.orgId), eq(integrations.provider, "paystack")))
      .limit(1);
    const plan = await planAllowsGiving(tx, ctx.orgId);
    return {
      connected: row?.status === "connected",
      info: row?.displayInfo ?? {},
      included: plan.allowed,
      planName: plan.planName,
      webhookUrl: appUrl(`/api/webhooks/giving/${ctx.orgId}`),
    };
  });
}

/* ─────────────────────────── The public give page ─────────────────────────── */

/** Whether a church takes online gifts, and the funds a giver can choose. */
export async function publicGiving(orgId: string) {
  return runInTenant(orgId, null, async (tx) => {
    const cfg = await loadConfig(tx, orgId);
    if (!cfg || !(await planAllowsGiving(tx, orgId)).allowed) return null;
    const list = await tx
      .select({ id: funds.id, name: funds.name, description: funds.description })
      .from(funds)
      .where(and(eq(funds.organizationId, orgId), eq(funds.isActive, true)))
      .orderBy(asc(funds.position), asc(funds.name));
    return list.length ? { funds: list, testMode: cfg.config.secretKey.startsWith("sk_test_") } : null;
  });
}

export const giftInput = z.object({
  fundId: z.uuid("Choose what you're giving to"),
  amount: z.string().transform((v, c) => {
    const m = parseAmount(v);
    if (m === null || m < MIN_GIFT * 100) {
      c.addIssue({ code: "custom", message: `The smallest online gift is ₦${MIN_GIFT}` });
      return z.NEVER;
    }
    if (m > MAX_GIFT * 100) {
      c.addIssue({ code: "custom", message: `For gifts over ₦${MAX_GIFT.toLocaleString("en-NG")}, please give by bank transfer` });
      return z.NEVER;
    }
    return m;
  }),
  name: z.string().trim().min(2, "Please tell us your name").max(120),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter your email so we can send a receipt").max(200)),
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s().-]/g, ""))
    .refine((v) => v === "" || /^\+?[0-9]{7,15}$/.test(v), "Enter a valid phone number, or leave it blank")
    .transform((v) => v || null),
});

/** Starts a gift and returns the Paystack page to send the giver to. */
export async function startGift(org: { id: string; slug: string; name: string }, raw: z.input<typeof giftInput>) {
  const input = giftInput.parse(raw);
  const reference = `kg_${randomBytes(12).toString("hex")}`;
  const { config, fund } = await runInTenant(org.id, null, async (tx) => {
    const cfg = await loadConfig(tx, org.id);
    if (!cfg || !(await planAllowsGiving(tx, org.id)).allowed) throw new NotFoundError("Online giving isn't available for this church.");
    const [fund] = await tx
      .select({ id: funds.id, name: funds.name })
      .from(funds)
      .where(and(eq(funds.id, input.fundId), eq(funds.organizationId, org.id), eq(funds.isActive, true)))
      .limit(1);
    if (!fund) throw new ValidationError("Choose what you're giving to.", { fundId: ["Choose a fund"] });
    await tx.insert(onlineGifts).values({
      organizationId: org.id,
      reference,
      fundId: fund.id,
      amountMinor: input.amount,
      currency: "NGN",
      name: input.name,
      email: input.email,
      phone: input.phone,
    });
    return { config: cfg.config, fund };
  });
  const tx = await initializeTransaction(
    {
      email: input.email,
      amountMinor: input.amount,
      currency: "NGN",
      reference,
      callbackUrl: appUrl(`/c/${org.slug}/give/thanks`),
      metadata: {
        koin_gift: true,
        custom_fields: [
          { display_name: "Fund", variable_name: "fund", value: fund.name },
          { display_name: "Giver", variable_name: "giver", value: input.name },
        ],
      },
    },
    config.secretKey,
  );
  return tx.authorization_url;
}

/* ─────────────────────────── Recording a paid gift ─────────────────────────── */

export type GiftOutcome =
  | { status: "paid"; amountMinor: number; currency: string; fundName: string; name: string; churchName: string; recordedNow: boolean }
  | { status: "pending" | "failed"; reason?: string }
  | { status: "unknown" };

/** Exactly one person in People with this email, or else this phone number. */
async function matchPerson(tx: Tx, orgId: string, email: string, phone: string | null) {
  const live = and(eq(people.organizationId, orgId), isNull(people.deletedAt));
  const byEmail = await tx
    .select({ id: people.id })
    .from(people)
    .where(and(live, sql`lower(${people.email}) = ${email.toLowerCase()}`))
    .limit(2);
  if (byEmail.length === 1) return byEmail[0]!.id;
  const digits = phone?.replace(/\D/g, "").slice(-10);
  if (byEmail.length === 0 && digits && digits.length === 10) {
    const byPhone = await tx
      .select({ id: people.id })
      .from(people)
      .where(and(live, sql`right(regexp_replace(coalesce(${people.phone}, ''), '\\D', '', 'g'), 10) = ${digits}`))
      .limit(2);
    if (byPhone.length === 1) return byPhone[0]!.id;
  }
  return null;
}

/**
 * Checks a gift with Paystack and, if it was paid in full, records it as a donation. Safe to call any
 * number of times and from both the return page and the webhook: only the first call records it.
 */
export async function completeGift(orgId: string, reference: string): Promise<GiftOutcome> {
  if (!/^kg_[a-f0-9]{24}$/.test(reference)) return { status: "unknown" };
  const loaded = await runInTenant(orgId, null, async (tx) => {
    const [gift] = await tx
      .select({ gift: onlineGifts, fundName: funds.name, churchName: organizations.name })
      .from(onlineGifts)
      .innerJoin(funds, eq(funds.id, onlineGifts.fundId))
      .innerJoin(organizations, eq(organizations.id, onlineGifts.organizationId))
      .where(and(eq(onlineGifts.organizationId, orgId), eq(onlineGifts.reference, reference)))
      .limit(1);
    return gift ? { ...gift, cfg: await loadConfig(tx, orgId) } : null;
  });
  if (!loaded) return { status: "unknown" };
  const { gift, fundName, churchName, cfg } = loaded;
  const paid = (recordedNow: boolean): GiftOutcome => ({ status: "paid", amountMinor: gift.amountMinor, currency: gift.currency, fundName, name: gift.name, churchName, recordedNow });
  if (gift.status === "paid") return paid(false);
  if (!cfg) return { status: "pending", reason: "Online giving was disconnected before this gift could be checked." };

  // Always ask Paystack directly, even when a webhook already described the transaction.
  let trx: PaystackTransaction;
  try {
    trx = await verifyTransaction(reference, cfg.config.secretKey);
  } catch {
    return { status: "pending", reason: "We couldn't check with Paystack just now." };
  }
  if (trx.status !== "success") {
    if (["failed", "abandoned", "reversed"].includes(trx.status)) {
      await runInTenant(orgId, null, (tx) =>
        tx
          .update(onlineGifts)
          .set({ status: "failed" })
          .where(and(eq(onlineGifts.id, gift.id), eq(onlineGifts.status, "pending"))),
      );
      return { status: "failed", reason: trx.gateway_response || undefined };
    }
    return { status: "pending" };
  }
  if (trx.amount !== gift.amountMinor || trx.currency !== gift.currency) {
    console.error(`[koin:giving] amount mismatch on ${reference}: expected ${gift.amountMinor} ${gift.currency}, got ${trx.amount} ${trx.currency}`);
    return { status: "pending", reason: "The amount paid doesn't match this gift. The church will look into it." };
  }

  const recorded = await runInTenant(orgId, null, async (tx) => {
    // Claim it: only one caller gets past this.
    const [claimed] = await tx
      .update(onlineGifts)
      .set({ status: "paid", paidAt: trx.paid_at ? new Date(trx.paid_at) : new Date() })
      .where(and(eq(onlineGifts.id, gift.id), eq(onlineGifts.status, "pending")))
      .returning({ id: onlineGifts.id, paidAt: onlineGifts.paidAt });
    if (!claimed) return false;
    const { timezone } = await churchCalendar(tx, orgId);
    const receivedAt = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(claimed.paidAt ?? new Date());
    const personId = await matchPerson(tx, orgId, gift.email, gift.phone);
    const [d] = await tx
      .insert(donations)
      .values({
        organizationId: orgId,
        personId,
        fundId: gift.fundId,
        amountMinor: gift.amountMinor,
        currency: gift.currency,
        method: "online",
        reference,
        receivedAt,
        note: personId ? null : `Online gift from ${gift.name} (${gift.email}${gift.phone ? `, ${gift.phone}` : ""})`,
      })
      .returning({ id: donations.id });
    await tx.update(onlineGifts).set({ donationId: d!.id, personId }).where(eq(onlineGifts.id, gift.id));
    await audit(tx, systemCtx(orgId), {
      action: "donation.recorded",
      summary: `Recorded an online gift to ${fundName}`,
      resourceType: "donation",
      resourceId: d!.id,
      metadata: { amountMinor: gift.amountMinor, currency: gift.currency, fund: fundName, reference, matched: !!personId },
    });
    return true;
  });
  if (recorded) {
    await sendEmail({
      to: gift.email,
      subject: `Thank you for your gift to ${churchName}`,
      text: [
        `Dear ${gift.name.split(" ")[0]},`,
        "",
        `Thank you for your gift of ${formatMoney(gift.amountMinor, gift.currency)} to ${fundName} at ${churchName}.`,
        "",
        `Reference: ${reference}`,
        `Date: ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`,
        "",
        "Please keep this email as your receipt. Paystack will also send you its own payment receipt.",
        "",
        `With gratitude,\n${churchName}`,
      ].join("\n"),
    }).catch(() => undefined);
  }
  return paid(recorded);
}

/** A Paystack webhook sent to this church's giving URL. Returns null when the signature is wrong. */
export async function handleGivingWebhook(orgId: string, raw: string, signature: string | null) {
  if (!z.uuid().safeParse(orgId).success) return null;
  const cfg = await runInTenant(orgId, null, (tx) => loadConfig(tx, orgId));
  if (!cfg || !validWebhookSignature(raw, signature, cfg.config.secretKey)) return null;
  let event: { event?: string; data?: PaystackTransaction };
  try {
    event = JSON.parse(raw);
  } catch {
    return { ignored: "bad json" };
  }
  const ref = event.data?.reference;
  // Only KOIN's own gifts and event tickets: the church may use the same Paystack account for other things.
  if (event.event !== "charge.success" || !(ref?.startsWith("kg_") || ref?.startsWith("kt_"))) return { ignored: event.event ?? "unknown" };
  if (ref.startsWith("kt_")) {
    const { completeTicket } = await import("./event-tickets");
    return { status: (await completeTicket(orgId, ref)).status };
  }
  const r = await completeGift(orgId, ref);
  return { status: r.status };
}

/* ─────────────────────────── Yearly statements ─────────────────────────── */

/** Everything one person gave in a calendar year, for a printable statement. */
export async function givingStatement(ctx: Ctx, personId: string, year: number) {
  ctx.require("giving.view");
  if (!z.uuid().safeParse(personId).success || !Number.isInteger(year) || year < 2000 || year > 2100) throw new NotFoundError("We couldn't find that statement.");
  return ctx.run(async (tx) => {
    const [person] = await tx
      .select({ id: people.id, firstName: people.firstName, lastName: people.lastName, email: people.email, phone: people.phone, address: people.address })
      .from(people)
      .where(and(eq(people.id, personId), eq(people.organizationId, ctx.orgId)))
      .limit(1);
    if (!person) throw new NotFoundError("We couldn't find that person.");
    const [church] = await tx.select({ name: organizations.name, city: organizations.city }).from(organizations).where(eq(organizations.id, ctx.orgId)).limit(1);
    const rows = await tx
      .select({ id: donations.id, receivedAt: donations.receivedAt, fundName: funds.name, amountMinor: donations.amountMinor, currency: donations.currency, method: donations.method, reference: donations.reference })
      .from(donations)
      .innerJoin(funds, eq(funds.id, donations.fundId))
      .where(and(eq(donations.organizationId, ctx.orgId), eq(donations.personId, personId), gte(donations.receivedAt, `${year}-01-01`), lt(donations.receivedAt, `${year + 1}-01-01`)))
      .orderBy(asc(donations.receivedAt));
    const totals = new Map<string, number>();
    const byFund = new Map<string, Map<string, number>>();
    for (const r of rows) {
      totals.set(r.currency, (totals.get(r.currency) ?? 0) + r.amountMinor);
      const f = byFund.get(r.fundName) ?? new Map<string, number>();
      f.set(r.currency, (f.get(r.currency) ?? 0) + r.amountMinor);
      byFund.set(r.fundName, f);
    }
    await audit(tx, ctx, { action: "giving.statement", summary: `Viewed the ${year} giving statement for ${person.firstName} ${person.lastName ?? ""}`.trim(), resourceType: "person", resourceId: person.id });
    return {
      person,
      church: church!,
      year,
      rows,
      totals: [...totals].map(([currency, total]) => ({ currency, total })),
      byFund: [...byFund].map(([fund, m]) => ({ fund, totals: [...m].map(([currency, total]) => ({ currency, total })) })),
    };
  });
}
