import "server-only";
import { and, asc, desc, eq, ilike, isNotNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { runAsSystem, runInTenant } from "@/server/db";
import { integrations, messageTemplates, messages, organizations, people, users } from "@/server/db/schema";
import { NotFoundError, ValidationError } from "@/server/errors";
import { resolveProvider } from "@/server/integrations";
import { recordActivity } from "./activity";
import { audit } from "./audit";
import { enqueueJob } from "./jobs";
import { assertWithinLimit } from "./limits";
import { findPersonOrThrow } from "./people";
import { renderTemplate, toWhatsAppNumber, whatsAppLink } from "@/lib/phone";
import { notify } from "./notifications";

export { renderTemplate };

/** Where a message to this person on this channel goes, or a clear reason it can't. */
function addressFor(
  person: { firstName: string; email: string | null; phone: string | null },
  channel: "whatsapp" | "email" | "sms",
  org: { country: string | null; timezone: string } | undefined,
): string {
  if (channel === "email") {
    if (!person.email) throw new ValidationError(`${person.firstName} doesn't have an email address yet.`);
    return person.email;
  }
  if (!person.phone) throw new ValidationError(`${person.firstName} doesn't have a phone number yet.`);
  const n = toWhatsAppNumber(person.phone, org?.country, org?.timezone);
  if (!n) throw new ValidationError(`${person.firstName}'s phone number (${person.phone}) doesn't look complete. Edit it to include the country code, e.g. +234 803 123 4567.`);
  return n;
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
export async function sendMessage(ctx: Ctx, raw: z.input<typeof sendInput>, existingTx?: Tx, extra: { broadcastId?: string } = {}) {
  ctx.require("messages.send");
  const input = sendInput.parse(raw);
  const exec = async (tx: Tx) => {
    const person = await findPersonOrThrow(tx, ctx.orgId, input.personId);
    const [org] = await tx
      .select({ name: organizations.name, country: organizations.country, timezone: organizations.timezone })
      .from(organizations)
      .where(eq(organizations.id, ctx.orgId));
    const to = addressFor(person, input.channel, org);
    if (input.templateId) {
      const [t] = await tx
        .select({ id: messageTemplates.id })
        .from(messageTemplates)
        .where(and(eq(messageTemplates.id, input.templateId), eq(messageTemplates.organizationId, ctx.orgId)));
      if (!t) throw new NotFoundError("That template no longer exists.");
    }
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
        broadcastId: extra.broadcastId,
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
        providerMessageId: messages.providerMessageId,
        toAddress: messages.toAddress,
        subject: messages.subject,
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

/**
 * Sends a template by key (used by automations). Silently skips people who
 * can't be reached. If WhatsApp isn't connected (or the number is unusable)
 * and the person has an email address, the template goes out by email instead.
 */
export async function sendTemplateByKey(ctx: Ctx, tx: Tx, personId: string, key: string) {
  const [t] = await tx
    .select()
    .from(messageTemplates)
    .where(and(eq(messageTemplates.organizationId, ctx.orgId), eq(messageTemplates.key, key)))
    .limit(1);
  if (!t) return null;
  const person = await findPersonOrThrow(tx, ctx.orgId, personId);
  const [org] = await tx.select({ country: organizations.country, timezone: organizations.timezone }).from(organizations).where(eq(organizations.id, ctx.orgId));
  let channel: "whatsapp" | "email" | "sms" | null = null;
  if (t.channel !== "email" && person.phone && toWhatsAppNumber(person.phone, org?.country, org?.timezone)) {
    const live = (await resolveProvider(tx, ctx.orgId, t.channel)).provider;
    channel = live || !person.email || !(await resolveProvider(tx, ctx.orgId, "email")).provider ? t.channel : "email";
  } else if (person.email) channel = "email";
  if (!channel) return null;
  return sendMessage(ctx, { personId, channel, body: t.body, subject: t.subject ?? (channel === "email" ? t.name : null), templateId: t.id }, tx);
}

/* ─────────────── WhatsApp from the user's own phone ─────────────── */

export const MANUAL_PROVIDER_ID = "manual:wa.me";

/**
 * Records a WhatsApp message the user is sending from their own WhatsApp
 * (click-to-chat). Works without any WhatsApp Business setup. Returns the
 * wa.me link with the personalised text, so the server and the history agree.
 */
export async function logManualWhatsApp(ctx: Ctx, raw: { personId: string; body: string; templateId?: string | null }) {
  ctx.require("messages.send");
  const input = z.object({ personId: z.uuid(), body: z.string().trim().min(1, "Write a message").max(4000), templateId: z.uuid().nullish() }).parse(raw);
  return ctx.run(async (tx) => {
    const person = await findPersonOrThrow(tx, ctx.orgId, input.personId);
    const [org] = await tx
      .select({ name: organizations.name, country: organizations.country, timezone: organizations.timezone })
      .from(organizations)
      .where(eq(organizations.id, ctx.orgId));
    const to = addressFor(person, "whatsapp", org);
    const body = renderTemplate(input.body, { first_name: person.preferredName || person.firstName, last_name: person.lastName, church_name: org?.name ?? "" });
    const [msg] = await tx
      .insert(messages)
      .values({
        organizationId: ctx.orgId,
        personId: person.id,
        channel: "whatsapp",
        toAddress: to,
        body,
        templateId: input.templateId,
        status: "sent",
        providerMessageId: MANUAL_PROVIDER_ID,
        sentAt: new Date(),
        sentById: ctx.userId,
      })
      .returning({ id: messages.id });
    await recordActivity(tx, ctx, {
      personId: person.id,
      type: "message",
      summary: "Sent WhatsApp message from their own phone",
      permission: "messages.view",
      resourceType: "message",
      resourceId: msg!.id,
    });
    return { id: msg!.id, link: whatsAppLink(to, body) };
  });
}

/* ─────────────────────────── Inbound ─────────────────────────── */

/**
 * Stores a WhatsApp message a person sent to the church's business number
 * (from the Meta webhook), links it to the matching person by phone number,
 * and tells whoever last messaged them.
 */
export async function receiveWhatsApp(input: { phoneNumberId: string; from: string; body: string; providerMessageId: string; profileName?: string }) {
  return runAsSystem(async (tx) => {
    const [integ] = await tx
      .select({ orgId: integrations.organizationId })
      .from(integrations)
      .where(and(eq(integrations.provider, "whatsapp"), eq(integrations.status, "connected"), sql`${integrations.displayInfo}->>'phoneNumberId' = ${input.phoneNumberId}`))
      .limit(1);
    if (!integ) return null;
    const orgId = integ.orgId;
    const [dupe] = await tx.select({ id: messages.id }).from(messages).where(and(eq(messages.organizationId, orgId), eq(messages.providerMessageId, input.providerMessageId))).limit(1);
    if (dupe) return dupe.id; // Meta retries webhooks; store each message once.
    const from = input.from.replace(/\D/g, "");
    const tail = from.slice(-9);
    // Prefer whoever the church last messaged at this number (numbers can be
    // shared, e.g. a family phone), else anyone whose phone matches.
    const [lastTo] = await tx
      .select({ personId: messages.personId })
      .from(messages)
      .where(and(eq(messages.organizationId, orgId), eq(messages.channel, "whatsapp"), eq(messages.direction, "outbound"), eq(messages.toAddress, from), isNotNull(messages.personId)))
      .orderBy(desc(messages.createdAt))
      .limit(1);
    const personCols = { id: people.id, firstName: people.firstName, lastName: people.lastName };
    const [person] = lastTo?.personId
      ? await tx.select(personCols).from(people).where(and(eq(people.organizationId, orgId), eq(people.id, lastTo.personId))).limit(1)
      : tail.length === 9
        ? await tx
            .select(personCols)
            .from(people)
            .where(and(eq(people.organizationId, orgId), sql`right(regexp_replace(coalesce(${people.phone}, ''), '\D', '', 'g'), 9) = ${tail}`))
            .orderBy(desc(people.createdAt))
            .limit(1)
        : [];
    const [msg] = await tx
      .insert(messages)
      .values({
        organizationId: orgId,
        personId: person?.id ?? null,
        channel: "whatsapp",
        direction: "inbound",
        toAddress: from,
        subject: person ? null : (input.profileName?.slice(0, 120) ?? null),
        body: input.body.slice(0, 4000),
        status: "delivered",
        providerMessageId: input.providerMessageId,
        sentAt: new Date(),
      })
      .returning({ id: messages.id });
    const name = person ? `${person.firstName} ${person.lastName}`.trim() : (input.profileName ?? `+${from}`);
    if (person) {
      await recordActivity(tx, { orgId, userId: null }, {
        personId: person.id,
        type: "message",
        summary: "Replied on WhatsApp",
        permission: "messages.view",
        resourceType: "message",
        resourceId: msg!.id,
      });
      const [last] = await tx
        .select({ sentById: messages.sentById })
        .from(messages)
        .where(and(eq(messages.organizationId, orgId), eq(messages.personId, person.id), eq(messages.direction, "outbound"), isNotNull(messages.sentById)))
        .orderBy(desc(messages.createdAt))
        .limit(1);
      const [org] = await tx.select({ slug: organizations.slug }).from(organizations).where(eq(organizations.id, orgId));
      if (last?.sentById) {
        await notify(tx, orgId, {
          userId: last.sentById,
          type: "system",
          title: `${name} replied on WhatsApp`,
          body: input.body.slice(0, 140),
          href: `/w/${org?.slug}/people/${person.id}`,
        });
      }
    }
    return msg!.id;
  });
}
