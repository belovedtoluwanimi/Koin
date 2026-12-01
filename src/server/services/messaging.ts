import "server-only";
import { and, asc, desc, eq, ilike, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { runInTenant } from "@/server/db";
import { messageTemplates, messages, organizations, people, users } from "@/server/db/schema";
import { NotFoundError, ValidationError } from "@/server/errors";
import { resolveProvider } from "@/server/integrations";
import { recordActivity } from "./activity";
import { audit } from "./audit";
import { enqueueJob } from "./jobs";
import { assertWithinLimit } from "./limits";
import { findPersonOrThrow } from "./people";

export function renderTemplate(body: string, vars: Record<string, string>) {
  return body.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, k: string) => vars[k] ?? "");
}

export const sendInput = z.object({
  personId: z.uuid(),
  channel: z.enum(["whatsapp", "email", "sms"]),
  body: z.string().trim().min(1, "Write a message").max(4000),
  subject: z.string().trim().max(200).nullish(),
  templateId: z.uuid().nullish(),
  scheduledFor: z.coerce.date().nullish(),
});

/**
 * Records an outbound message and queues delivery.
 * If the channel has no connected provider the message is stored as
 * `not_sent` with the reason — KOIN never pretends a message went out.
 */
export async function sendMessage(ctx: Ctx, raw: z.input<typeof sendInput>, existingTx?: Tx) {
  ctx.require("messages.send");
  const input = sendInput.parse(raw);
  const exec = async (tx: Tx) => {
    const person = await findPersonOrThrow(tx, ctx.orgId, input.personId);
    const to = input.channel === "email" ? person.email : person.phone;
    if (!to) {
      throw new ValidationError(
        input.channel === "email" ? `${person.firstName} doesn't have an email address yet.` : `${person.firstName} doesn't have a phone number yet.`,
      );
    }
    if (input.templateId) {
      const [t] = await tx
        .select({ id: messageTemplates.id })
        .from(messageTemplates)
        .where(and(eq(messageTemplates.id, input.templateId), eq(messageTemplates.organizationId, ctx.orgId)));
      if (!t) throw new NotFoundError("That template no longer exists.");
    }
    const [org] = await tx.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, ctx.orgId));
    const body = renderTemplate(input.body, {
      first_name: person.preferredName || person.firstName,
      last_name: person.lastName,
      church_name: org?.name ?? "",
    });

    const resolution = await resolveProvider(tx, ctx.orgId, input.channel);
    const scheduled = input.scheduledFor && input.scheduledFor.getTime() > Date.now() + 60_000;
    if (resolution.provider && input.channel === "whatsapp") await assertWithinLimit(tx, ctx.orgId, "whatsappMessagesPerMonth");

    const [msg] = await tx
      .insert(messages)
      .values({
        organizationId: ctx.orgId,
        personId: person.id,
        channel: input.channel,
        toAddress: to,
        subject: input.subject,
        body,
        templateId: input.templateId,
        status: resolution.provider ? (scheduled ? "scheduled" : "queued") : "not_sent",
        statusReason: resolution.provider ? null : resolution.reason,
        scheduledFor: scheduled ? input.scheduledFor : null,
        sentById: ctx.userId,
      })
      .returning();
    if (resolution.provider) {
      await enqueueJob(tx, ctx.orgId, "send_message", { messageId: msg!.id }, scheduled ? input.scheduledFor! : new Date());
    }
    await recordActivity(tx, ctx, {
      personId: person.id,
      type: "message",
      summary: resolution.provider
        ? `${scheduled ? "Scheduled" : "Sent"} ${input.channel === "whatsapp" ? "WhatsApp" : input.channel} message`
        : `Drafted ${input.channel === "whatsapp" ? "WhatsApp" : input.channel} message (not sent — channel not connected)`,
      permission: "messages.view",
      resourceType: "message",
      resourceId: msg!.id,
    });
    return msg!;
  };
  return existingTx ? exec(existingTx) : ctx.run(exec);
}

/** Delivers a queued message. Called by the job worker. */
export async function deliverMessage(orgId: string, messageId: string) {
  await runInTenant(orgId, null, async (tx) => {
    const [msg] = await tx
      .select()
      .from(messages)
      .where(and(eq(messages.id, messageId), eq(messages.organizationId, orgId)))
      .limit(1);
    if (!msg || !["queued", "scheduled"].includes(msg.status)) return;
    const resolution = await resolveProvider(tx, orgId, msg.channel);
    if (!resolution.provider) {
      await tx.update(messages).set({ status: "not_sent", statusReason: resolution.reason }).where(eq(messages.id, msg.id));
      return;
    }
    const result = await resolution.provider.send({ to: msg.toAddress, body: msg.body, subject: msg.subject });
    await tx
      .update(messages)
      .set(
        result.ok
          ? { status: result.status, providerMessageId: result.providerMessageId, sentAt: new Date(), statusReason: null }
          : { status: result.status, statusReason: result.reason },
      )
      .where(eq(messages.id, msg.id));
  });
}

export async function retryMessage(ctx: Ctx, id: string) {
  ctx.require("messages.send");
  await ctx.run(async (tx) => {
    const [msg] = await tx
      .select()
      .from(messages)
      .where(and(eq(messages.id, id), eq(messages.organizationId, ctx.orgId)))
      .limit(1);
    if (!msg) throw new NotFoundError("We couldn't find that message.");
    if (!["failed", "not_sent"].includes(msg.status)) throw new ValidationError("Only failed or unsent messages can be retried.");
    const resolution = await resolveProvider(tx, ctx.orgId, msg.channel);
    if (!resolution.provider) throw new ValidationError(resolution.reason);
    await tx.update(messages).set({ status: "queued", statusReason: null }).where(eq(messages.id, id));
    await enqueueJob(tx, ctx.orgId, "send_message", { messageId: id });
  });
}

export async function listMessages(ctx: Ctx, opts: { personId?: string; q?: string; before?: Date; limit?: number } = {}) {
  ctx.require("messages.view");
  const term = opts.q?.trim().slice(0, 100);
  return ctx.run((tx) =>
    tx
      .select({
        id: messages.id,
        channel: messages.channel,
        direction: messages.direction,
        body: messages.body,
        status: messages.status,
        statusReason: messages.statusReason,
        scheduledFor: messages.scheduledFor,
        createdAt: messages.createdAt,
        personId: messages.personId,
        personFirst: people.firstName,
        personLast: people.lastName,
        senderName: users.name,
      })
      .from(messages)
      .leftJoin(people, eq(people.id, messages.personId))
      .leftJoin(users, eq(users.id, messages.sentById))
      .where(
        and(
          eq(messages.organizationId, ctx.orgId),
          opts.personId ? eq(messages.personId, opts.personId) : undefined,
          opts.before ? lt(messages.createdAt, opts.before) : undefined,
          term
            ? or(ilike(messages.body, `%${term}%`), sql`lower(${people.firstName} || ' ' || ${people.lastName}) like ${`%${term.toLowerCase()}%`}`)
            : undefined,
        ),
      )
      .orderBy(desc(messages.createdAt))
      .limit(Math.min(opts.limit ?? 50, 100)),
  );
}

/* ─────────────────────────── Templates ─────────────────────────── */

export async function listTemplates(ctx: Ctx) {
  if (!ctx.can("messages.send") && !ctx.can("messages.manage")) ctx.require("messages.send");
  return ctx.run((tx) =>
    tx
      .select()
      .from(messageTemplates)
      .where(eq(messageTemplates.organizationId, ctx.orgId))
      .orderBy(asc(messageTemplates.category), asc(messageTemplates.name)),
  );
}

export const templateInput = z.object({
  name: z.string().trim().min(2).max(80),
  category: z.string().trim().min(2).max(40),
  channel: z.enum(["whatsapp", "email", "sms"]).default("whatsapp"),
  subject: z.string().trim().max(200).nullish(),
  body: z.string().trim().min(2).max(2000),
});

export async function saveTemplate(ctx: Ctx, id: string | null, raw: z.input<typeof templateInput>) {
  ctx.require("messages.manage");
  const input = templateInput.parse(raw);
  return ctx.run(async (tx) => {
    if (id) {
      const [t] = await tx
        .update(messageTemplates)
        .set(input)
        .where(and(eq(messageTemplates.id, id), eq(messageTemplates.organizationId, ctx.orgId)))
        .returning({ id: messageTemplates.id });
      if (!t) throw new NotFoundError("We couldn't find that template.");
    } else {
      const key = `${input.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}_${Date.now().toString(36)}`;
      await tx.insert(messageTemplates).values({ ...input, key, organizationId: ctx.orgId });
    }
    await audit(tx, ctx, { action: "template.saved", summary: `Saved message template "${input.name}"`, resourceType: "template" });
  });
}

export async function deleteTemplate(ctx: Ctx, id: string) {
  ctx.require("messages.manage");
  await ctx.run(async (tx) => {
    const [t] = await tx
      .delete(messageTemplates)
      .where(and(eq(messageTemplates.id, id), eq(messageTemplates.organizationId, ctx.orgId)))
      .returning({ name: messageTemplates.name });
    if (!t) throw new NotFoundError("We couldn't find that template.");
    await audit(tx, ctx, { action: "template.deleted", summary: `Deleted message template "${t.name}"`, resourceType: "template" });
  });
}

/** Sends a template by key (used by automations). Silently skips people who can't be reached. */
export async function sendTemplateByKey(ctx: Ctx, tx: Tx, personId: string, key: string) {
  const [t] = await tx
    .select()
    .from(messageTemplates)
    .where(and(eq(messageTemplates.organizationId, ctx.orgId), eq(messageTemplates.key, key)))
    .limit(1);
  if (!t) return null;
  const person = await findPersonOrThrow(tx, ctx.orgId, personId);
  const channel = t.channel === "email" ? (person.email ? "email" : null) : person.phone ? t.channel : person.email ? "email" : null;
  if (!channel) return null;
  return sendMessage(ctx, { personId, channel, body: t.body, subject: t.subject, templateId: t.id }, tx);
}

