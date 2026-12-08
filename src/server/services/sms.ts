import "server-only";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Ctx, OrgContext } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { integrations } from "@/server/db/schema";
import { decryptJson, encryptJson } from "@/server/encryption";
import { ValidationError } from "@/server/errors";
import { TermiiProvider, type TermiiConfig } from "@/server/integrations/termii";
import { toWhatsAppNumber } from "@/lib/phone";
import { audit } from "./audit";
import { assertWithinLimit, getPlan, usage } from "./limits";

/** The longest WhatsApp message KOIN will re-send as an SMS (three SMS pages), so a long broadcast doesn't run up a bill. */
export const SMS_FALLBACK_MAX_CHARS = 459;

const connectInput = z.object({
  apiKey: z.string().trim().min(10, "Paste the full API key from your Termii dashboard"),
  senderId: z
    .string()
    .trim()
    .min(3, "Sender IDs are 3 to 11 characters")
    .max(11, "Sender IDs are 3 to 11 characters")
    .regex(/^[A-Za-z0-9 ]+$/, "Use letters and numbers only"),
  route: z.enum(["generic", "dnd"]).default("generic"),
  fallback: z.boolean().default(true),
});

/** SMS needs a plan that includes it (a limit of 0 means it doesn't). */
async function assertPlanHasSms(tx: Tx, orgId: string) {
  const plan = await getPlan(tx, orgId);
  if (plan?.limits.smsPerMonth === 0) throw new ValidationError(`SMS isn't included in the ${plan.name} plan. It comes with Growth and above: see Billing.`);
}

export async function connectSms(ctx: Ctx, raw: z.input<typeof connectInput>) {
  ctx.require("integrations.manage");
  const input = connectInput.parse(raw);
  await ctx.run((tx) => assertPlanHasSms(tx, ctx.orgId));
  const check = await TermiiProvider.verify(input);
  if (!check.ok) throw new ValidationError(check.reason ?? "Termii rejected this API key.");
  const config: TermiiConfig = { apiKey: input.apiKey, senderId: input.senderId, route: input.route };
  await ctx.run(async (tx) => {
    const values = {
      organizationId: ctx.orgId,
      provider: "sms" as const,
      status: "connected" as const,
      encryptedConfig: encryptJson(config),
      displayInfo: display(config, input.fallback, check.balance),
      connectedById: ctx.userId,
    };
    await tx
      .insert(integrations)
      .values(values)
      .onConflictDoUpdate({ target: [integrations.organizationId, integrations.provider], set: values });
    await audit(tx, ctx, { action: "integration.connected", summary: `Connected SMS (Termii, sender ${input.senderId})`, resourceType: "integration" });
  });
}

const display = (c: TermiiConfig, fallback: boolean, balance?: string): Record<string, string> => ({
  provider: "Termii",
  senderId: c.senderId,
  route: c.route,
  fallback: fallback ? "on" : "off",
  ...(balance ? { balance } : {}),
});

async function loadSms(tx: Tx, orgId: string) {
  const [row] = await tx
    .select()
    .from(integrations)
    .where(and(eq(integrations.organizationId, orgId), eq(integrations.provider, "sms")))
    .limit(1);
  if (!row || row.status !== "connected" || !row.encryptedConfig) throw new ValidationError("Connect SMS first.");
  return { row, config: decryptJson<TermiiConfig>(row.encryptedConfig) };
}

/** Changes the sender ID, route and fallback without re-entering the API key. */
export async function saveSmsSettings(ctx: Ctx, raw: { senderId: string; route: string; fallback: boolean }) {
  ctx.require("integrations.manage");
  const input = connectInput.omit({ apiKey: true }).parse(raw);
  await ctx.run(async (tx) => {
    const { row, config } = await loadSms(tx, ctx.orgId);
    const next: TermiiConfig = { ...config, senderId: input.senderId, route: input.route };
    await tx
      .update(integrations)
      .set({ encryptedConfig: encryptJson(next), displayInfo: display(next, input.fallback, row.displayInfo.balance) })
      .where(eq(integrations.id, row.id));
    await audit(tx, ctx, { action: "integration.updated", summary: "Updated the SMS settings", resourceType: "integration" });
  });
}

/** Sends a real test SMS (counted like any other). */
export async function sendSmsTest(ctx: OrgContext, rawPhone: string) {
  ctx.require("integrations.manage");
  const to = toWhatsAppNumber(rawPhone, ctx.org.country, ctx.org.timezone);
  if (!to) throw new ValidationError("Enter a full phone number, e.g. +234 803 123 4567.");
  const config = await ctx.run(async (tx) => {
    await assertWithinLimit(tx, ctx.orgId, "smsPerMonth");
    return (await loadSms(tx, ctx.orgId)).config;
  });
  const r = await new TermiiProvider(config).send({ to, body: `This is a test SMS from ${ctx.org.name} on KOIN.` });
  if (!r.ok) throw new ValidationError(r.reason);
  return `+${to}`;
}

/** Whether automatic WhatsApp messages that can't go should be sent by SMS instead. */
export async function smsFallbackOn(tx: Tx, orgId: string) {
  const [row] = await tx
    .select({ status: integrations.status, displayInfo: integrations.displayInfo })
    .from(integrations)
    .where(and(eq(integrations.organizationId, orgId), eq(integrations.provider, "sms")))
    .limit(1);
  return row?.status === "connected" && row.displayInfo.fallback === "on";
}

/** What the Integrations page shows about SMS on this plan. */
export async function smsPlanStatus(ctx: Ctx) {
  ctx.require("integrations.manage");
  return ctx.run(async (tx) => {
    const plan = await getPlan(tx, ctx.orgId);
    const limit = plan?.limits.smsPerMonth ?? null;
    return { planName: plan?.name ?? "current", included: limit !== 0, limit, used: (await usage(tx, ctx.orgId)).smsPerMonth };
  });
}
