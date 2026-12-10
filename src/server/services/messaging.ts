import "server-only";
import { and, asc, desc, eq, ilike, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { runAsSystem, runInTenant } from "@/server/db";
import { groupMembers, groups, integrations, messageTemplates, messages, organizations, people, users } from "@/server/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { resolveProvider } from "@/server/integrations";
import { recordActivity } from "./activity";
import { audit } from "./audit";
import { enqueueJob } from "./jobs";
import { assertWithinLimit } from "./limits";
import { SMS_FALLBACK_MAX_CHARS, smsFallbackOn } from "./sms";
import { LimitError } from "@/server/errors";
import { groupVisibility } from "./groups";
import { findPersonOrThrow } from "./people";
import { renderTemplate, toWhatsAppNumber, whatsAppLink } from "@/lib/phone";
import { notify } from "./notifications";
import { applyWhatsAppKeyword, consentKeyword, consentProblem, unsubscribeUrl } from "./consent";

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

/** About six SMS pages: longer than that is a letter, not a text. */
const SMS_MAX_CHARS = 918;
const channelName = (c: string) => (c === "whatsapp" ? "WhatsApp" : c === "sms" ? "SMS" : c);

/**
 * Whether a WhatsApp message that can't go may be sent by SMS instead: the church turned the
 * fallback on, the person agreed to SMS (and didn't reply STOP), it's short, and the plan has room.
 */
async function smsFallbackPossible(
  tx: Tx,
  orgId: string,
  person: { smsOptIn: boolean; whatsappOptOutAt: Date | null },
  body: string,
) {
  if (!person.smsOptIn || person.whatsappOptOutAt || body.length > SMS_FALLBACK_MAX_CHARS) return false;
  if (!(await smsFallbackOn(tx, orgId))) return false;
  try {
    await assertWithinLimit(tx, orgId, "smsPerMonth");
  } catch (e) {
    if (e instanceof LimitError) return false;
    throw e;
  }
  return true;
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
 * Who a sender may message by person id: anyone in the directory with people.view, otherwise
 * only members of groups they lead or oversee (a group leader messaging their own group).
 */
async function assertCanMessage(tx: Tx, ctx: Ctx, personId: string) {
  if (ctx.can("people.view")) return;
  const groupsTheyLead = groupVisibility(ctx);
  if (groupsTheyLead) {
    const [m] = await tx
      .select({ personId: groupMembers.personId })
      .from(groupMembers)
      .innerJoin(groups, eq(groups.id, groupMembers.groupId))
      .where(and(eq(groupMembers.personId, personId), eq(groupMembers.organizationId, ctx.orgId), groupsTheyLead))
      .limit(1);
    if (m) return;
  }
  throw new ForbiddenError("You can message the people in groups you lead. To message anyone else you need access to People.");
}

/**
 * Records an outbound message and queues delivery.
 * If the channel has no connected provider the message is stored as
 * `not_sent` with the reason — KOIN never pretends a message went out.
 */
export async function sendMessage(
  ctx: Ctx,
  raw: z.input<typeof sendInput>,
  existingTx?: Tx,
  extra: { broadcastId?: string; mediaUrl?: string | null; /** The caller has already checked this sender may reach this person. */ personChecked?: boolean } = {},
) {
  ctx.require("messages.send");
  const input = sendInput.parse(raw);
  const exec = async (tx: Tx) => {
    if (!extra.personChecked) await assertCanMessage(tx, ctx, input.personId);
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

    if (input.channel === "sms" && body.length > SMS_MAX_CHARS) {
      throw new ValidationError(`That's too long for SMS (${body.length} characters; up to ${SMS_MAX_CHARS}, about six SMS). Shorten it or send it on WhatsApp.`);
    }
    let channel = input.channel;
    let connected = await resolveProvider(tx, ctx.orgId, channel);
    // No consent, no automatic message: it is kept in their history with the reason, and nothing is sent.
    let blocked = consentProblem(person, channel);
    // WhatsApp can't reach them (not connected, or they haven't agreed): SMS instead, if the church wants that and they agreed to SMS.
    if (channel === "whatsapp" && (!connected.provider || blocked) && (await smsFallbackPossible(tx, ctx.orgId, person, body))) {
      channel = "sms";
      connected = await resolveProvider(tx, ctx.orgId, "sms");
      blocked = null;
    }
    const resolution = connected.provider && blocked ? { provider: null, reason: blocked } : connected;
    const scheduled = input.scheduledFor && input.scheduledFor.getTime() > Date.now() + 60_000;
    if (resolution.provider && channel === "whatsapp") await assertWithinLimit(tx, ctx.orgId, "whatsappMessagesPerMonth");
    if (resolution.provider && channel === "sms") await assertWithinLimit(tx, ctx.orgId, "smsPerMonth");

    const [msg] = await tx
      .insert(messages)
      .values({
        organizationId: ctx.orgId,
        personId: person.id,
        channel,
        toAddress: to,
        subject: input.subject,
        body,
        templateId: input.templateId,
        status: resolution.provider ? (scheduled ? "scheduled" : "queued") : "not_sent",
        statusReason: resolution.provider ? null : resolution.reason,
        scheduledFor: scheduled ? input.scheduledFor : null,
        sentById: ctx.userId,
        broadcastId: extra.broadcastId,
        // SMS can't carry a picture.
        mediaUrl: channel === "sms" ? null : (extra.mediaUrl ?? null),
      })
      .returning();
    if (resolution.provider) {
      await enqueueJob(tx, ctx.orgId, "send_message", { messageId: msg!.id }, scheduled ? input.scheduledFor! : new Date());
    }
    await recordActivity(tx, ctx, {
      personId: person.id,
      type: "message",
      summary: resolution.provider
        ? `${scheduled ? "Scheduled" : "Sent"} ${channelName(channel)} message${channel !== input.channel ? " (WhatsApp couldn't reach them)" : ""}`
        : `Drafted ${channelName(channel)} message (not sent — ${connected.provider ? "no permission to message them" : "channel not connected"})`,
      permission: "messages.view",
      resourceType: "message",
      resourceId: msg!.id,
    });
    return msg!;
  };
  return existingTx ? exec(existingTx) : ctx.run(exec);
}

/**
 * Delivers a queued message. Called by the job worker.
 *
 * At most once: the message is marked "delivery started" (and committed)
 * before it is handed to WhatsApp or email. If the worker dies mid-send, the
 * retried job finds that mark and records an honest failure instead of
 * sending again, because KOIN can't know whether the first attempt arrived.
 */
export async function deliverMessage(orgId: string, messageId: string) {
  const claimed = await runInTenant(orgId, null, async (tx) => {
    const [msg] = await tx
      .select()
      .from(messages)
      .where(and(eq(messages.id, messageId), eq(messages.organizationId, orgId)))
      .limit(1);
    if (!msg || !["queued", "scheduled"].includes(msg.status)) return null;
    const stop = async (status: "failed" | "not_sent", statusReason: string) => {
      await tx.update(messages).set({ status, statusReason }).where(eq(messages.id, msg.id));
      return null;
    };
    if (msg.deliveryStartedAt) {
      return stop("failed", "Sending was interrupted, so KOIN can't tell whether this arrived. Check with them before sending it again.");
    }
    let body = msg.body;
    if (msg.personId && msg.direction === "outbound") {
      // Consent is checked again at delivery: they may have replied STOP after this was scheduled.
      const [p] = await tx
        .select({
          firstName: people.firstName,
          preferredName: people.preferredName,
          whatsappOptIn: people.whatsappOptIn,
          whatsappOptOutAt: people.whatsappOptOutAt,
          emailOptOutAt: people.emailOptOutAt,
          smsOptIn: people.smsOptIn,
          orgName: organizations.name,
        })
        .from(people)
        .innerJoin(organizations, eq(organizations.id, people.organizationId))
        .where(and(eq(people.id, msg.personId), eq(people.organizationId, orgId)))
        .limit(1);
      const blocked = p ? consentProblem(p, msg.channel) : null;
      if (blocked) return stop("not_sent", blocked);
      const unsub = msg.channel === "email" ? unsubscribeUrl(msg.personId) : null;
      if (unsub) body = `${body}\n\n—\nDon't want emails from ${p?.orgName ?? "this church"}? Unsubscribe: ${unsub}`;
    }
    const resolution = await resolveProvider(tx, orgId, msg.channel);
    if (!resolution.provider) return stop("not_sent", resolution.reason);
    const [mine] = await tx
      .update(messages)
      .set({ deliveryStartedAt: new Date() })
      .where(and(eq(messages.id, msg.id), isNull(messages.deliveryStartedAt)))
      .returning({ id: messages.id });
    if (!mine) return null; // Another worker got there first.
    return { msg, body, provider: resolution.provider };
  });
  if (!claimed) return;

  const { msg, body, provider } = claimed;
  let result: Awaited<ReturnType<typeof provider.send>>;
  try {
    result = await provider.send({ to: msg.toAddress, body, subject: msg.subject, imageUrl: msg.mediaUrl });
  } catch (e) {
    // Nothing was handed over (the provider threw before answering): allow the job to try again.
    await runInTenant(orgId, null, (tx) => tx.update(messages).set({ deliveryStartedAt: null }).where(eq(messages.id, msg.id)));
    throw e;
  }
  await runInTenant(orgId, null, async (tx) => {
    await tx
      .update(messages)
      .set(
        result.ok
          ? { status: result.status, providerMessageId: result.providerMessageId, sentAt: new Date(), statusReason: null }
          : { status: result.status, statusReason: result.reason },
      )
      .where(eq(messages.id, msg.id));
    // WhatsApp couldn't deliver it: follow with an SMS if the church and the person want that.
    if (!result.ok && msg.channel === "whatsapp" && msg.personId && msg.direction === "outbound") await followWithSms(tx, orgId, msg);
  });
}

async function followWithSms(tx: Tx, orgId: string, msg: typeof messages.$inferSelect) {
  const [person] = await tx
    .select({ smsOptIn: people.smsOptIn, whatsappOptOutAt: people.whatsappOptOutAt })
    .from(people)
    .where(and(eq(people.id, msg.personId!), eq(people.organizationId, orgId), isNull(people.deletedAt)));
  if (!person || !(await smsFallbackPossible(tx, orgId, person, msg.body))) return;
  const sms = await resolveProvider(tx, orgId, "sms");
  if (!sms.provider) return;
  const [next] = await tx
    .insert(messages)
    .values({
      organizationId: orgId,
      personId: msg.personId,
      channel: "sms",
      toAddress: msg.toAddress,
      body: msg.body,
      templateId: msg.templateId,
      status: "queued",
      sentById: msg.sentById,
      broadcastId: msg.broadcastId,
    })
    .returning({ id: messages.id });
  await enqueueJob(tx, orgId, "send_message", { messageId: next!.id });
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
    if (msg.personId) {
      const person = await findPersonOrThrow(tx, ctx.orgId, msg.personId);
      const blocked = consentProblem(person, msg.channel);
      if (blocked) throw new ValidationError(blocked);
    }
    await tx.update(messages).set({ status: "queued", statusReason: null, deliveryStartedAt: null }).where(eq(messages.id, id));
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
  const canWhatsApp = !consentProblem(person, "whatsapp");
  if (t.channel !== "email" && !canWhatsApp && person.email && !consentProblem(person, "email") && (await resolveProvider(tx, ctx.orgId, "email")).provider) {
    channel = "email"; // They haven't agreed to WhatsApp, but email reaches them.
  } else if (t.channel !== "email" && person.phone && toWhatsAppNumber(person.phone, org?.country, org?.timezone)) {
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
            .where(and(eq(people.organizationId, orgId), sql`right(regexp_replace(coalesce(${people.phone}, ''), '\\D', '', 'g'), 9) = ${tail}`))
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
    const keyword = consentKeyword(input.body);
    if (keyword) await handleConsentReply(tx, orgId, from, keyword, person?.id ?? null);
    if (person) {
      await recordActivity(tx, { orgId, userId: null }, {
        personId: person.id,
        type: "message",
        summary: keyword === "stop" ? "Replied STOP on WhatsApp: no more WhatsApp messages from the church" : keyword === "start" ? "Replied START on WhatsApp: happy to receive messages again" : "Replied on WhatsApp",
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
      if (last?.sentById) {
        await notify(tx, orgId, {
          userId: last.sentById,
          type: "system",
          title: `${name} replied on WhatsApp`,
          body: input.body.slice(0, 140),
          href: `/people/${person.id}`,
        });
      }
    }
    return msg!.id;
  });
}

/**
 * A STOP or START reply: updates everyone with that number, then confirms on
 * WhatsApp (they've just written, so a normal message is allowed) and keeps
 * the confirmation in their history.
 */
async function handleConsentReply(tx: Tx, orgId: string, from: string, keyword: "stop" | "start", personId: string | null) {
  const changed = await applyWhatsAppKeyword(tx, orgId, from, keyword);
  if (!changed) return;
  const [org] = await tx.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, orgId));
  const church = org?.name ?? "the church";
  const body =
    keyword === "stop"
      ? `You won't receive any more WhatsApp messages from ${church} through KOIN. Reply START at any time to receive them again.`
      : `Thank you. You'll receive WhatsApp messages from ${church} again. Reply STOP at any time to stop them.`;
  const resolution = await resolveProvider(tx, orgId, "whatsapp");
  const result = resolution.provider ? await resolution.provider.send({ to: from, body }) : null;
  await tx.insert(messages).values({
    organizationId: orgId,
    personId,
    channel: "whatsapp",
    toAddress: from,
    body,
    status: result ? result.status : "not_sent",
    statusReason: result ? (result.ok ? null : result.reason) : "WhatsApp isn't connected.",
    providerMessageId: result?.ok ? result.providerMessageId : null,
    sentAt: result?.ok ? new Date() : null,
  });
}
