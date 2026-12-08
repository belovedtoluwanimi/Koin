import "server-only";
import { and, asc, count, desc, eq, gte, inArray, isNull, lte, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { monthStart } from "@/lib/dates";
import { CURRENCIES, parseAmount } from "@/lib/money";
import type { Ctx } from "@/server/authz/context";
import { donations, funds, people, users } from "@/server/db/schema";
import { NotFoundError, ValidationError } from "@/server/errors";
import { audit } from "./audit";
import { churchCalendar } from "./calendar";

/**
 * Giving records (no payment processor). Sensitive by design:
 * - every read requires `giving.view`, every write `giving.manage`;
 * - nothing here writes to the activity timeline or global search;
 * - exports and deletions are audited.
 */

const uuid = z.uuid();
const METHODS = ["cash", "transfer", "card", "other"] as const;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date").refine((v) => !Number.isNaN(Date.parse(v)), "Choose a valid date");
const amount = z
  .union([z.string(), z.number()])
  .transform((v, c) => {
    const m = parseAmount(v);
    if (m === null || m <= 0) {
      c.addIssue({ code: "custom", message: "Enter an amount, e.g. 25000" });
      return z.NEVER;
    }
    if (m > 100_000_000_000_00) {
      c.addIssue({ code: "custom", message: "That amount looks too large" });
      return z.NEVER;
    }
    return m;
  });
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullish();

export const donationInput = z.object({
  personId: z.uuid().nullish().or(z.literal("").transform(() => null)),
  fundId: z.uuid("Choose a fund"),
  amount,
  currency: z.enum(CURRENCIES).default("NGN"),
  method: z.enum(METHODS).default("cash"),
  reference: optional(120),
  receivedAt: isoDate,
  note: optional(500),
});

export const batchInput = z.object({
  receivedAt: isoDate,
  currency: z.enum(CURRENCIES).default("NGN"),
  method: z.enum(METHODS).default("cash"),
  note: optional(500),
  amounts: z.record(z.string(), z.string()),
});

/* ─────────────────────────── Funds ─────────────────────────── */

export async function listFunds(ctx: Ctx, activeOnly = false) {
  ctx.require("giving.view");
  return ctx.run((tx) =>
    tx
      .select()
      .from(funds)
      .where(and(eq(funds.organizationId, ctx.orgId), activeOnly ? eq(funds.isActive, true) : undefined))
      .orderBy(asc(funds.position), asc(funds.name)),
  );
}

export async function saveFund(ctx: Ctx, id: string | null, raw: { name: string; description?: string | null; isActive?: boolean }) {
  ctx.require("giving.manage");
  const input = z
    .object({ name: z.string().trim().min(2, "Name the fund").max(60), description: optional(300), isActive: z.boolean().default(true) })
    .parse(raw);
  return ctx.run(async (tx) => {
    const [dupe] = await tx
      .select({ id: funds.id })
      .from(funds)
      .where(and(eq(funds.organizationId, ctx.orgId), sql`lower(${funds.name}) = lower(${input.name})`))
      .limit(1);
    if (dupe && dupe.id !== id) throw new ValidationError("There's already a fund with that name.", { name: ["Already exists"] });
    if (id) {
      if (!uuid.safeParse(id).success) throw new NotFoundError("We couldn't find that fund.");
      const [f] = await tx
        .update(funds)
        .set(input)
        .where(and(eq(funds.id, id), eq(funds.organizationId, ctx.orgId)))
        .returning({ id: funds.id });
      if (!f) throw new NotFoundError("We couldn't find that fund.");
      return f.id;
    }
    const [{ n }] = (await tx.select({ n: count() }).from(funds).where(eq(funds.organizationId, ctx.orgId))) as [{ n: number }];
    const [f] = await tx.insert(funds).values({ ...input, organizationId: ctx.orgId, position: n }).returning({ id: funds.id });
    await audit(tx, ctx, { action: "fund.created", summary: `Added giving fund "${input.name}"`, resourceType: "fund", resourceId: f!.id });
    return f!.id;
  });
}

/* ─────────────────────────── Donations ─────────────────────────── */

export async function recordDonation(ctx: Ctx, raw: z.input<typeof donationInput>) {
  ctx.require("giving.manage");
  const input = donationInput.parse(raw);
  return ctx.run(async (tx) => {
    const [fund] = await tx
      .select({ id: funds.id, name: funds.name })
      .from(funds)
      .where(and(eq(funds.id, input.fundId), eq(funds.organizationId, ctx.orgId)))
      .limit(1);
    if (!fund) throw new NotFoundError("We couldn't find that fund.");
    if (input.personId) {
      const [p] = await tx
        .select({ id: people.id })
        .from(people)
        .where(and(eq(people.id, input.personId), eq(people.organizationId, ctx.orgId), isNull(people.deletedAt)))
        .limit(1);
      if (!p) throw new NotFoundError("We couldn't find that person.");
    }
    const [d] = await tx
      .insert(donations)
      .values({
        organizationId: ctx.orgId,
        personId: input.personId ?? null,
        fundId: fund.id,
        amountMinor: input.amount,
        currency: input.currency,
        method: input.method,
        reference: input.reference ?? null,
        receivedAt: input.receivedAt,
        note: input.note ?? null,
        recordedById: ctx.userId,
      })
      .returning({ id: donations.id });
    await audit(tx, ctx, {
      action: "donation.recorded",
      summary: `Recorded a ${input.personId ? "gift" : "anonymous gift"} to ${fund.name}`,
      resourceType: "donation",
      resourceId: d!.id,
      metadata: { amountMinor: input.amount, currency: input.currency, fund: fund.name },
    });
    return d!.id;
  });
}

/** A Sunday offering batch: one anonymous total per fund. */
export async function recordOfferingBatch(ctx: Ctx, raw: z.input<typeof batchInput>) {
  ctx.require("giving.manage");
  const input = batchInput.parse(raw);
  const lines: { fundId: string; amount: number }[] = [];
  const errors: Record<string, string[]> = {};
  for (const [fundId, value] of Object.entries(input.amounts)) {
    if (!value.trim()) continue;
    const m = parseAmount(value);
    if (!uuid.safeParse(fundId).success) continue;
    if (m === null || m <= 0) errors[`amount_${fundId}`] = ["Enter an amount, e.g. 125000"];
    else lines.push({ fundId, amount: m });
  }
  if (Object.keys(errors).length) throw new ValidationError("Check the highlighted amounts.", errors);
  if (lines.length === 0) throw new ValidationError("Enter at least one amount.");
  return ctx.run(async (tx) => {
    const valid = await tx
      .select({ id: funds.id, name: funds.name })
      .from(funds)
      .where(and(eq(funds.organizationId, ctx.orgId), inArray(funds.id, lines.map((l) => l.fundId))));
    const byId = new Map(valid.map((f) => [f.id, f.name]));
    const rows = lines.filter((l) => byId.has(l.fundId));
    if (rows.length === 0) throw new NotFoundError("We couldn't find those funds.");
    await tx.insert(donations).values(
      rows.map((l) => ({
        organizationId: ctx.orgId,
        personId: null,
        fundId: l.fundId,
        amountMinor: l.amount,
        currency: input.currency,
        method: input.method,
        receivedAt: input.receivedAt,
        note: input.note ?? "Sunday offering",
        recordedById: ctx.userId,
      })),
    );
    const total = rows.reduce((s, l) => s + l.amount, 0);
    await audit(tx, ctx, {
      action: "donation.batch_recorded",
      summary: `Recorded an offering batch for ${input.receivedAt} across ${rows.length} fund${rows.length === 1 ? "" : "s"}`,
      resourceType: "donation",
      metadata: { totalMinor: total, currency: input.currency, funds: rows.map((l) => byId.get(l.fundId)) },
    });
    return { funds: rows.length, total, currency: input.currency };
  });
}

export async function deleteDonation(ctx: Ctx, id: string) {
  ctx.require("giving.manage");
  if (!uuid.safeParse(id).success) throw new NotFoundError("We couldn't find that gift.");
  await ctx.run(async (tx) => {
    const [d] = await tx
      .delete(donations)
      .where(and(eq(donations.id, id), eq(donations.organizationId, ctx.orgId)))
      .returning();
    if (!d) throw new NotFoundError("We couldn't find that gift.");
    await audit(tx, ctx, {
      action: "donation.deleted",
      summary: `Deleted a gift recorded for ${d.receivedAt}`,
      resourceType: "donation",
      resourceId: d.id,
      metadata: { amountMinor: d.amountMinor, currency: d.currency },
    });
  });
}

export type DonationFilter = { fundId?: string; method?: string; from?: string; to?: string; personId?: string; anonymous?: boolean; page?: number; pageSize?: number };

function filterWhere(ctx: Ctx, f: DonationFilter): SQL | undefined {
  const valid = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) ? d : undefined);
  return and(
    eq(donations.organizationId, ctx.orgId),
    f.fundId && uuid.safeParse(f.fundId).success ? eq(donations.fundId, f.fundId) : undefined,
    f.method && ([...METHODS, "online"] as string[]).includes(f.method) ? eq(donations.method, f.method as (typeof METHODS)[number] | "online") : undefined,
    valid(f.from) ? gte(donations.receivedAt, valid(f.from)!) : undefined,
    valid(f.to) ? lte(donations.receivedAt, valid(f.to)!) : undefined,
    f.personId && uuid.safeParse(f.personId).success ? eq(donations.personId, f.personId) : undefined,
    f.anonymous ? isNull(donations.personId) : undefined,
  );
}

export async function listDonations(ctx: Ctx, f: DonationFilter = {}) {
  ctx.require("giving.view");
  const pageSize = Math.min(Math.max(f.pageSize ?? 25, 1), 100);
  const page = Math.max(f.page ?? 1, 1);
  const where = filterWhere(ctx, f);
  return ctx.run(async (tx) => {
    const rows = await tx
      .select({
        id: donations.id,
        amountMinor: donations.amountMinor,
        currency: donations.currency,
        method: donations.method,
        reference: donations.reference,
        receivedAt: donations.receivedAt,
        note: donations.note,
        fundName: funds.name,
        personId: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        recordedBy: users.name,
      })
      .from(donations)
      .innerJoin(funds, eq(funds.id, donations.fundId))
      .leftJoin(people, eq(people.id, donations.personId))
      .leftJoin(users, eq(users.id, donations.recordedById))
      .where(where)
      .orderBy(desc(donations.receivedAt), desc(donations.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const totals = await tx
      .select({ currency: donations.currency, total: sql<number>`sum(${donations.amountMinor})::bigint`.mapWith(Number), n: count() })
      .from(donations)
      .where(where)
      .groupBy(donations.currency);
    return { rows, totals, total: totals.reduce((s, t) => s + t.n, 0), page, pageSize };
  });
}

/** Totals by fund for the current month (church time) — or a given range. */
export async function givingSummary(ctx: Ctx, range?: { from: string; to: string }) {
  ctx.require("giving.view");
  return ctx.run(async (tx) => {
    const { today } = await churchCalendar(tx, ctx.orgId);
    const from = range?.from ?? monthStart(today);
    const to = range?.to ?? today;
    const byFund = await tx
      .select({
        fundId: funds.id,
        fundName: funds.name,
        currency: donations.currency,
        total: sql<number>`sum(${donations.amountMinor})::bigint`.mapWith(Number),
        gifts: count(),
      })
      .from(donations)
      .innerJoin(funds, eq(funds.id, donations.fundId))
      .where(and(eq(donations.organizationId, ctx.orgId), gte(donations.receivedAt, from), lte(donations.receivedAt, to)))
      .groupBy(funds.id, funds.name, funds.position, donations.currency)
      .orderBy(asc(funds.position));
    const [givers] = await tx
      .select({ n: sql<number>`count(distinct ${donations.personId})::int` })
      .from(donations)
      .where(and(eq(donations.organizationId, ctx.orgId), gte(donations.receivedAt, from), lte(donations.receivedAt, to)));
    const totals = new Map<string, number>();
    for (const r of byFund) totals.set(r.currency, (totals.get(r.currency) ?? 0) + r.total);
    return { from, to, byFund, totals: [...totals].map(([currency, total]) => ({ currency, total })), givers: givers?.n ?? 0 };
  });
}

/** One person's giving (profile). */
export async function personGiving(ctx: Ctx, personId: string) {
  ctx.require("giving.view");
  if (!uuid.safeParse(personId).success) throw new NotFoundError("We couldn't find that person.");
  return ctx.run(async (tx) => {
    const { today } = await churchCalendar(tx, ctx.orgId);
    const yearStart = `${today.slice(0, 4)}-01-01`;
    const rows = await tx
      .select({
        id: donations.id,
        amountMinor: donations.amountMinor,
        currency: donations.currency,
        method: donations.method,
        receivedAt: donations.receivedAt,
        fundName: funds.name,
      })
      .from(donations)
      .innerJoin(funds, eq(funds.id, donations.fundId))
      .where(and(eq(donations.organizationId, ctx.orgId), eq(donations.personId, personId)))
      .orderBy(desc(donations.receivedAt))
      .limit(10);
    const ytd = await tx
      .select({ currency: donations.currency, total: sql<number>`sum(${donations.amountMinor})::bigint`.mapWith(Number), n: count() })
      .from(donations)
      .where(and(eq(donations.organizationId, ctx.orgId), eq(donations.personId, personId), gte(donations.receivedAt, yearStart)))
      .groupBy(donations.currency);
    return { recent: rows, yearToDate: ytd, year: today.slice(0, 4) };
  });
}

const csvCell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV of donations matching the filters. Requires giving.manage; audited. */
export async function exportDonationsCsv(ctx: Ctx, f: DonationFilter = {}, ip?: string) {
  ctx.require("giving.view");
  ctx.require("giving.manage");
  return ctx.run(async (tx) => {
    const rows = await tx
      .select({
        receivedAt: donations.receivedAt,
        firstName: people.firstName,
        lastName: people.lastName,
        email: people.email,
        fund: funds.name,
        amountMinor: donations.amountMinor,
        currency: donations.currency,
        method: donations.method,
        reference: donations.reference,
        note: donations.note,
      })
      .from(donations)
      .innerJoin(funds, eq(funds.id, donations.fundId))
      .leftJoin(people, eq(people.id, donations.personId))
      .where(filterWhere(ctx, f))
      .orderBy(asc(donations.receivedAt), asc(donations.createdAt))
      .limit(50000);
    await audit(tx, ctx, { action: "giving.exported", summary: `Exported ${rows.length} giving records to CSV`, resourceType: "donation", metadata: { count: rows.length, filters: f } }, ip);
    const header = ["date", "giver", "email", "fund", "amount", "currency", "method", "reference", "note"];
    const lines = rows.map((r) =>
      [
        r.receivedAt,
        r.firstName ? `${r.firstName} ${r.lastName}`.trim() : "Anonymous",
        r.email,
        r.fund,
        (r.amountMinor / 100).toFixed(2),
        r.currency,
        r.method,
        r.reference,
        r.note,
      ]
        .map(csvCell)
        .join(","),
    );
    return [header.join(","), ...lines].join("\n");
  });
}
