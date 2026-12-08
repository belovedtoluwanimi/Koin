import "server-only";
import { and, arrayContains, count, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { renderTemplate, toWhatsAppNumber, whatsAppLink } from "@/lib/phone";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { activities, broadcasts, groupMembers, groups, messageTemplates, messages, organizations, people, scheduledJobs } from "@/server/db/schema";
import { NotFoundError, ValidationError } from "@/server/errors";
import { resolveProvider } from "@/server/integrations";
import { audit } from "./audit";
import { consentProblem } from "./consent";
import { assertWithinLimit } from "./limits";
import { kickWorker } from "./jobs";
import { MANUAL_PROVIDER_ID } from "./messaging";
import { SMS_FALLBACK_MAX_CHARS, smsFallbackOn } from "./sms";

/** The most people one broadcast can reach (keeps a send inside one request). */
export const MAX_RECIPIENTS = 2000;

export const audienceSchema = z.object({
  statuses: z.array(z.enum(["visitor", "regular", "member", "inactive"])).max(4).default([]),
  groupId: z.uuid().nullish(),
  tag: z.string().trim().max(60).nullish(),
  ministry: z.string().trim().max(80).nullish(),
});
export type Audience = z.infer<typeof audienceSchema>;

export const broadcastInput = z.object({
  name: z.string().trim().min(2, "Give the broadcast a name").max(120),
  channel: z.enum(["whatsapp", "email"]),
  body: z.string().trim().min(2, "Write the message").max(2000),
  subject: z.string().trim().max(200).nullish(),
  templateId: z.uuid().nullish(),
  audience: audienceSchema,
});

type Org = { name: string; country: string | null; timezone: string };
export type Recipient = { id: string; firstName: string; lastName: string; preferredName: string | null; address: string; bySms?: boolean };

/** An automatic WhatsApp broadcast also reaches, by SMS, people who agreed only to SMS (when the church turned that on). */
async function smsFallbackFor(tx: Tx, orgId: string, channel: "whatsapp" | "email", body: string) {
  if (channel !== "whatsapp" || body.length > SMS_FALLBACK_MAX_CHARS) return false;
  if (!(await smsFallbackOn(tx, orgId))) return false;
  return !!(await resolveProvider(tx, orgId, "whatsapp")).provider && !!(await resolveProvider(tx, orgId, "sms")).provider;
}

async function orgOf(tx: Tx, orgId: string): Promise<Org> {
  const [o] = await tx.select({ name: organizations.name, country: organizations.country, timezone: organizations.timezone }).from(organizations).where(eq(organizations.id, orgId));
  if (!o) throw new NotFoundError("Church not found.");
  return o;
}

/**
 * Everyone the audience matches, and who of them this channel can reach.
 * People who haven't agreed to WhatsApp, replied STOP, or unsubscribed from
 * email are left out and counted in `noConsent`, for automatic and
 * tap-through broadcasts alike.
 */
async function resolveAudience(tx: Tx, orgId: string, audience: Audience, channel: "whatsapp" | "email", org: Org, smsFallback = false) {
  const rows = await tx
    .select({
      id: people.id,
      firstName: people.firstName,
      lastName: people.lastName,
      preferredName: people.preferredName,
      phone: people.phone,
      email: people.email,
      whatsappOptIn: people.whatsappOptIn,
      whatsappOptOutAt: people.whatsappOptOutAt,
      emailOptOutAt: people.emailOptOutAt,
      smsOptIn: people.smsOptIn,
    })
    .from(people)
    .where(
      and(
        eq(people.organizationId, orgId),
        isNull(people.deletedAt),
        audience.statuses.length ? inArray(people.status, audience.statuses) : undefined,
        audience.tag ? arrayContains(people.tags, [audience.tag]) : undefined,
        audience.ministry ? arrayContains(people.ministries, [audience.ministry]) : undefined,
        audience.groupId
          ? inArray(
              people.id,
              tx.select({ id: groupMembers.personId }).from(groupMembers).where(and(eq(groupMembers.organizationId, orgId), eq(groupMembers.groupId, audience.groupId))),
            )
          : undefined,
      ),
    )
    .orderBy(people.firstName, people.lastName)
    .limit(MAX_RECIPIENTS + 1);
  const reachable: Recipient[] = [];
  let noConsent = 0;
  for (const r of rows.slice(0, MAX_RECIPIENTS)) {
    const address = channel === "email" ? r.email : toWhatsAppNumber(r.phone, org.country, org.timezone);
    if (!address) continue;
    const bySms = channel === "whatsapp" && !!consentProblem(r, channel) && smsFallback && r.smsOptIn && !r.whatsappOptOutAt;
    if (consentProblem(r, channel) && !bySms) {
      noConsent++;
      continue;
    }
    reachable.push({ id: r.id, firstName: r.firstName, lastName: r.lastName, preferredName: r.preferredName, address, bySms });
  }
  return { matched: Math.min(rows.length, MAX_RECIPIENTS), tooMany: rows.length > MAX_RECIPIENTS, reachable, noConsent };
}

/** Recipient count for the composer, before anything is sent. */
export async function previewBroadcast(ctx: Ctx, raw: { channel: "whatsapp" | "email"; audience: z.input<typeof audienceSchema>; body?: string }) {
  ctx.require("messages.manage");
  const audience = audienceSchema.parse(raw.audience);
  return ctx.run(async (tx) => {
    const org = await orgOf(tx, ctx.orgId);
    const r = await resolveAudience(tx, ctx.orgId, audience, raw.channel, org, await smsFallbackFor(tx, ctx.orgId, raw.channel, raw.body ?? ""));
    const automatic = !!(await resolveProvider(tx, ctx.orgId, raw.channel)).provider;
    return {
      matched: r.matched,
      reachable: r.reachable.length,
      bySms: r.reachable.filter((p) => p.bySms).length,
      noConsent: r.noConsent,
      tooMany: r.tooMany,
      automatic,
      sample: r.reachable.slice(0, 5).map((p) => p.preferredName || p.firstName),
    };
  });
}

/**
 * Creates a broadcast. With a connected provider (WhatsApp Business or email)
 * every message is queued for automatic delivery. Without WhatsApp Business,
 * the broadcast becomes a tap-through list: each tap opens WhatsApp on the
 * user's phone with that person's message ready, and records it.
 */
export async function createBroadcast(ctx: Ctx, raw: z.input<typeof broadcastInput>, opts: { imageUrl?: string | null; tx?: Tx } = {}) {
  ctx.require("messages.manage");
  ctx.require("messages.send");
  const input = broadcastInput.parse(raw);
  const exec = async (tx: Tx) => {
    const org = await orgOf(tx, ctx.orgId);
    const { reachable, tooMany, noConsent } = await resolveAudience(tx, ctx.orgId, input.audience, input.channel, org, await smsFallbackFor(tx, ctx.orgId, input.channel, input.body));
    if (tooMany) throw new ValidationError(`That audience is larger than ${MAX_RECIPIENTS} people. Narrow it with a status, group or tag.`);
    if (!reachable.length) {
      throw new ValidationError(
        noConsent
          ? input.channel === "email"
            ? "Everyone in that audience has unsubscribed from church emails."
            : "Nobody in that audience has agreed to receive WhatsApp messages yet."
          : input.channel === "email"
            ? "Nobody in that audience has an email address."
            : "Nobody in that audience has a usable phone number.",
      );
    }
    const automatic = !!(await resolveProvider(tx, ctx.orgId, input.channel)).provider;
    if (input.channel === "email" && !automatic) throw new ValidationError("Email isn't configured for KOIN yet, so an email broadcast can't be sent.");
    // One plan check for the whole broadcast, before anything is queued (not one per person).
    const bySms = reachable.filter((p) => p.bySms).length;
    if (automatic && input.channel === "whatsapp") await assertWithinLimit(tx, ctx.orgId, "whatsappMessagesPerMonth", reachable.length - bySms);
    if (bySms) await assertWithinLimit(tx, ctx.orgId, "smsPerMonth", bySms);
    const [b] = await tx
      .insert(broadcasts)
      .values({
        organizationId: ctx.orgId,
        channel: input.channel,
        name: input.name,
        body: input.body,
        subject: input.subject,
        templateId: input.templateId,
        audience: input.audience,
        status: automatic ? "sent" : "sending",
        totalCount: reachable.length,
        createdById: ctx.userId,
        sentAt: automatic ? new Date() : null,
      })
      .returning({ id: broadcasts.id });
    if (automatic) await queueBroadcastMessages(tx, ctx, b!.id, input, reachable, org, opts.imageUrl ?? null);
    await audit(tx, ctx, {
      action: "broadcast.created",
      summary: `${automatic ? "Sent" : "Prepared"} broadcast “${input.name}” to ${reachable.length} ${reachable.length === 1 ? "person" : "people"}`,
      resourceType: "broadcast",
      resourceId: b!.id,
    });
    return { id: b!.id, automatic, count: reachable.length, noConsent };
  };
  return opts.tx ? exec(opts.tx) : ctx.run(exec);
}

const BATCH = 500;

/**
 * Queues one message per recipient in batches (three inserts per 500 people,
 * not several queries per person), so a large broadcast is quick and can't
 * time out half-way. Delivery happens in the background, a few at a time;
 * consent is checked again when each one is sent.
 */
async function queueBroadcastMessages(
  tx: Tx,
  ctx: Ctx,
  broadcastId: string,
  input: z.infer<typeof broadcastInput>,
  recipients: Recipient[],
  org: Org,
  imageUrl: string | null,
) {
  if (input.templateId) {
    const [t] = await tx.select({ id: messageTemplates.id }).from(messageTemplates).where(and(eq(messageTemplates.id, input.templateId), eq(messageTemplates.organizationId, ctx.orgId)));
    if (!t) throw new NotFoundError("That template no longer exists.");
  }
  const channelName = input.channel === "whatsapp" ? "WhatsApp" : "email";
  const now = new Date();
  for (let i = 0; i < recipients.length; i += BATCH) {
    const batch = recipients.slice(i, i + BATCH);
    const rows = await tx
      .insert(messages)
      .values(
        batch.map((p) => ({
          organizationId: ctx.orgId,
          personId: p.id,
          channel: p.bySms ? ("sms" as const) : input.channel,
          toAddress: p.address,
          subject: input.subject ?? (input.channel === "email" ? input.name : null),
          body: renderTemplate(input.body, { first_name: p.preferredName || p.firstName, last_name: p.lastName, church_name: org.name }),
          templateId: input.templateId,
          status: "queued" as const,
          sentById: ctx.userId,
          broadcastId,
          mediaUrl: p.bySms ? null : imageUrl,
        })),
      )
      .returning({ id: messages.id, personId: messages.personId, channel: messages.channel });
    await tx.insert(scheduledJobs).values(rows.map((m) => ({ organizationId: ctx.orgId, kind: "send_message", payload: { messageId: m.id }, runAt: now })));
    await tx.insert(activities).values(
      rows.map((m) => ({
        organizationId: ctx.orgId,
        actorId: ctx.userId,
        personId: m.personId,
        type: "message",
        summary: `Sent ${m.channel === "sms" ? "SMS" : channelName} message (broadcast “${input.name}”)`,
        permission: "messages.view",
        resourceType: "message",
        resourceId: m.id,
        occurredAt: now,
      })),
    );
  }
  kickWorker();
}

export async function listBroadcasts(ctx: Ctx) {
  ctx.require("messages.manage");
  return ctx.run(async (tx) => {
    const rows = await tx.select().from(broadcasts).where(eq(broadcasts.organizationId, ctx.orgId)).orderBy(desc(broadcasts.createdAt)).limit(50);
    if (!rows.length) return [];
    const stats = await tx
      .select({ id: messages.broadcastId, status: messages.status, n: count() })
      .from(messages)
      .where(and(eq(messages.organizationId, ctx.orgId), inArray(messages.broadcastId, rows.map((r) => r.id))))
      .groupBy(messages.broadcastId, messages.status);
    return rows.map((r) => {
      const s = stats.filter((x) => x.id === r.id);
      const n = (k: string[]) => s.filter((x) => k.includes(x.status)).reduce((a, x) => a + Number(x.n), 0);
      return { ...r, sent: n(["sent", "delivered", "read"]), read: n(["read"]), failed: n(["failed", "not_sent"]), pending: n(["queued", "scheduled"]) };
    });
  });
}

/** One broadcast with each recipient's message status (and, for tap-through broadcasts, their ready-made WhatsApp link). */
export async function getBroadcast(ctx: Ctx, id: string) {
  ctx.require("messages.manage");
  return ctx.run(async (tx) => {
    const [b] = await tx.select().from(broadcasts).where(and(eq(broadcasts.id, id), eq(broadcasts.organizationId, ctx.orgId)));
    if (!b) throw new NotFoundError("We couldn't find that broadcast.");
    const org = await orgOf(tx, ctx.orgId);
    const sent = await tx
      .select({ personId: messages.personId, status: messages.status, statusReason: messages.statusReason })
      .from(messages)
      .where(and(eq(messages.organizationId, ctx.orgId), eq(messages.broadcastId, id), isNotNull(messages.personId)));
    const byPerson = new Map(sent.map((m) => [m.personId!, m]));
    const manual = b.status === "sending";
    let recipients: (Recipient & { status: string | null; statusReason: string | null; link: string | null })[];
    if (manual) {
      const { reachable } = await resolveAudience(tx, ctx.orgId, audienceSchema.parse(b.audience), "whatsapp", org);
      recipients = reachable.map((p) => {
        const text = renderTemplate(b.body, { first_name: p.preferredName || p.firstName, last_name: p.lastName, church_name: org.name });
        const m = byPerson.get(p.id);
        return { ...p, status: m?.status ?? null, statusReason: m?.statusReason ?? null, link: whatsAppLink(p.address, text) };
      });
    } else {
      const ids = [...byPerson.keys()];
      const ps = ids.length
        ? await tx.select({ id: people.id, firstName: people.firstName, lastName: people.lastName, preferredName: people.preferredName }).from(people).where(and(eq(people.organizationId, ctx.orgId), inArray(people.id, ids)))
        : [];
      recipients = ps
        .map((p) => ({ ...p, address: "", status: byPerson.get(p.id)?.status ?? null, statusReason: byPerson.get(p.id)?.statusReason ?? null, link: null }))
        .sort((a, b2) => a.firstName.localeCompare(b2.firstName));
    }
    const groupName = b.audience && typeof b.audience === "object" && "groupId" in b.audience && b.audience.groupId
      ? ((await tx.select({ name: groups.name }).from(groups).where(and(eq(groups.organizationId, ctx.orgId), eq(groups.id, String(b.audience.groupId)))))[0]?.name ?? null)
      : null;
    return { broadcast: b, recipients, manual, groupName };
  });
}

/** Records one tap-through WhatsApp send; completes the broadcast when everyone is done. */
export async function markBroadcastSent(ctx: Ctx, broadcastId: string, personId: string) {
  ctx.require("messages.send");
  return ctx.run(async (tx) => {
    const [b] = await tx.select().from(broadcasts).where(and(eq(broadcasts.id, broadcastId), eq(broadcasts.organizationId, ctx.orgId)));
    if (!b) throw new NotFoundError("We couldn't find that broadcast.");
    const [already] = await tx.select({ id: messages.id }).from(messages).where(and(eq(messages.broadcastId, broadcastId), eq(messages.personId, personId))).limit(1);
    if (!already) {
      const org = await orgOf(tx, ctx.orgId);
      const [p] = await tx.select().from(people).where(and(eq(people.id, personId), eq(people.organizationId, ctx.orgId), isNull(people.deletedAt)));
      if (!p) throw new NotFoundError("That person is no longer in your directory.");
      const to = toWhatsAppNumber(p.phone, org.country, org.timezone);
      if (!to) throw new ValidationError(`${p.firstName}'s phone number needs a country code.`);
      await tx.insert(messages).values({
        organizationId: ctx.orgId,
        personId,
        channel: "whatsapp",
        toAddress: to,
        body: renderTemplate(b.body, { first_name: p.preferredName || p.firstName, last_name: p.lastName, church_name: org.name }),
        templateId: b.templateId,
        status: "sent",
        providerMessageId: MANUAL_PROVIDER_ID,
        sentAt: new Date(),
        sentById: ctx.userId,
        broadcastId,
      });
    }
    const [{ n }] = (await tx.select({ n: count() }).from(messages).where(eq(messages.broadcastId, broadcastId))) as [{ n: number }];
    if (Number(n) >= b.totalCount && b.status !== "sent") {
      await tx.update(broadcasts).set({ status: "sent", sentAt: new Date() }).where(eq(broadcasts.id, broadcastId));
    }
    return Number(n);
  });
}

/** Tags and ministries in use, for the audience picker. */
export async function audienceOptions(ctx: Ctx) {
  ctx.require("messages.manage");
  return ctx.run(async (tx) => {
    const gs = await tx.select({ id: groups.id, name: groups.name }).from(groups).where(and(eq(groups.organizationId, ctx.orgId), isNull(groups.deletedAt))).orderBy(groups.name);
    const tags = await tx.execute<{ v: string }>(sql`select distinct unnest(tags) as v from people where organization_id = ${ctx.orgId} and deleted_at is null order by 1 limit 100`);
    const mins = await tx.execute<{ v: string }>(sql`select distinct unnest(ministries) as v from people where organization_id = ${ctx.orgId} and deleted_at is null order by 1 limit 100`);
    return { groups: gs, tags: [...tags].map((r) => r.v), ministries: [...mins].map((r) => r.v) };
  });
}
