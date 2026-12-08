import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Tx } from "@/server/db";
import { runAsSystem } from "@/server/db";
import { organizations, people } from "@/server/db/schema";
import { appUrl } from "@/server/email";
import { env } from "@/server/env";

/**
 * Messaging consent. KOIN only sends automatic WhatsApp messages to people who
 * agreed to them, never to anyone who replied STOP, and never emails anyone who
 * unsubscribed. Messages a leader sends from their own phone are their own
 * conversation, so they aren't blocked (the interface warns instead).
 */

type ConsentFields = {
  firstName: string;
  preferredName?: string | null;
  whatsappOptIn: boolean;
  whatsappOptOutAt: Date | null;
  emailOptOutAt: Date | null;
  smsOptIn?: boolean;
};

/** Why this person can't be messaged automatically on this channel, or null if they can. */
export function consentProblem(person: ConsentFields, channel: "whatsapp" | "email" | "sms"): string | null {
  const name = person.preferredName || person.firstName;
  if (channel === "email") return person.emailOptOutAt ? `${name} unsubscribed from church emails.` : null;
  if (channel === "sms") return person.smsOptIn ? null : `${name} hasn't agreed to receive SMS. Tick "Happy to receive SMS" on their profile once they agree.`;
  if (person.whatsappOptOutAt) return `${name} replied STOP, so KOIN won't send them messages. They can reply START to receive them again.`;
  if (!person.whatsappOptIn) return `${name} hasn't agreed to receive messages on WhatsApp. Tick "Happy to receive WhatsApp messages" on their profile once they agree.`;
  return null;
}

/** The SQL filter for people who can be messaged automatically on a channel. */
export function consentFilter(channel: "whatsapp" | "email") {
  return channel === "email" ? isNull(people.emailOptOutAt) : and(eq(people.whatsappOptIn, true), isNull(people.whatsappOptOutAt));
}

/* ─────────────────────────── WhatsApp STOP / START ─────────────────────────── */

const STOP_WORDS = new Set(["stop", "stop all", "stopall", "unsubscribe", "opt out", "optout", "cancel", "end", "quit"]);
const START_WORDS = new Set(["start", "unstop", "subscribe", "opt in", "optin"]);

/** "stop", "start", or null, for an inbound WhatsApp message. Only a message that is just the keyword counts. */
export function consentKeyword(body: string): "stop" | "start" | null {
  const word = body.trim().toLowerCase().replace(/[.!\s]+$/g, "").replace(/\s+/g, " ");
  if (STOP_WORDS.has(word)) return "stop";
  if (START_WORDS.has(word)) return "start";
  return null;
}

/**
 * Applies a STOP or START reply to everyone in the church with this WhatsApp
 * number (a family may share a phone). Returns how many records changed.
 */
export async function applyWhatsAppKeyword(tx: Tx, orgId: string, waNumber: string, keyword: "stop" | "start"): Promise<number> {
  const tail = waNumber.replace(/\D/g, "").slice(-9);
  if (tail.length < 9) return 0;
  const samePhone = sql`right(regexp_replace(coalesce(${people.phone}, ''), '\\D', '', 'g'), 9) = ${tail}`;
  const rows = await tx
    .update(people)
    .set(keyword === "stop" ? { whatsappOptIn: false, whatsappOptOutAt: new Date() } : { whatsappOptIn: true, whatsappOptOutAt: null })
    .where(and(eq(people.organizationId, orgId), isNull(people.deletedAt), samePhone))
    .returning({ id: people.id });
  return rows.length;
}

/* ─────────────────────────── Email unsubscribe ─────────────────────────── */

function unsubscribeKey(): string | null {
  const k = env().ENCRYPTION_KEY;
  return k ? createHmac("sha256", k).update("koin:email-unsubscribe:v1").digest("hex") : null;
}

function sign(personId: string, key: string) {
  return createHmac("sha256", key).update(personId).digest("base64url").slice(0, 32);
}

/** A link that lets this person stop church emails, or null if the server can't sign links. */
export function unsubscribeUrl(personId: string): string | null {
  const key = unsubscribeKey();
  return key ? appUrl(`/unsubscribe/${personId}.${sign(personId, key)}`) : null;
}

/** The person id in a valid unsubscribe token, or null. */
export function readUnsubscribeToken(token: string): string | null {
  const key = unsubscribeKey();
  const [personId, sig] = token.split(".");
  if (!key || !personId || !sig || !/^[0-9a-f-]{36}$/i.test(personId)) return null;
  const want = Buffer.from(sign(personId, key));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got) ? personId : null;
}

/** Who the unsubscribe page is for (first name and church only). */
export async function unsubscribeTarget(token: string) {
  const personId = readUnsubscribeToken(token);
  if (!personId) return null;
  return runAsSystem(async (tx) => {
    const [p] = await tx
      .select({ firstName: people.firstName, preferredName: people.preferredName, church: organizations.name, optedOutAt: people.emailOptOutAt })
      .from(people)
      .innerJoin(organizations, eq(organizations.id, people.organizationId))
      .where(and(eq(people.id, personId), isNull(people.deletedAt)))
      .limit(1);
    return p ? { name: p.preferredName || p.firstName, church: p.church, done: !!p.optedOutAt } : null;
  });
}

export async function unsubscribeEmail(token: string, resubscribe = false): Promise<boolean> {
  const personId = readUnsubscribeToken(token);
  if (!personId) return false;
  return runAsSystem(async (tx) => {
    const r = await tx
      .update(people)
      .set({ emailOptOutAt: resubscribe ? null : new Date() })
      .where(and(eq(people.id, personId), isNull(people.deletedAt)))
      .returning({ id: people.id });
    return r.length > 0;
  });
}
