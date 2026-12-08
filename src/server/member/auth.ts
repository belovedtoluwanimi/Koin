import "server-only";
import { randomInt, timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";
import { toWhatsAppNumber } from "@/lib/phone";
import { clientInfo } from "@/server/auth/session";
import { randomToken, sha256 } from "@/server/auth/crypto";
import { runAsSystem, runInTenant, type Tx } from "@/server/db";
import { memberAccounts, memberLoginCodes, memberSessions, messages, organizations, organizationSettings, people } from "@/server/db/schema";
import { appUrl, emailConfigured, sendEmail } from "@/server/email";
import { resolveProvider } from "@/server/integrations";
import { rateLimit } from "@/server/rate-limit";
import { assertWithinLimit } from "@/server/services/limits";

/**
 * Member sign-in for the member app at /m/<church>. Completely separate from team sign-in: its own
 * accounts, sessions and cookie (scoped to the church's /m path), so a member can never reach team
 * pages or permissions. Members sign in with a 6-digit code sent to the email or phone the church has
 * for them (email also carries a one-tap link). Nothing here says whether someone is in the directory.
 */

export const MEMBER_COOKIE = "koin_member";
const SESSION_DAYS = 90;
const DAY = 86_400_000;
const CODE_MINUTES = 15;
const MAX_ATTEMPTS = 5;
const TOUCH_MS = 10 * 60 * 1000;

const cookiePath = (slug: string) => `/m/${slug}`;

export type Church = { id: string; slug: string; name: string; country: string | null; timezone: string; logoFileId: string | null; city: string | null; language: string };

/** A church whose member app is on (and that isn't closing). */
export const memberChurch = cache(async (slug: string): Promise<Church | null> => {
  if (!/^[a-z0-9-]{2,64}$/.test(slug)) return null;
  const [org] = await runAsSystem((tx) =>
    tx
      .select({
        id: organizations.id,
        slug: organizations.slug,
        name: organizations.name,
        country: organizations.country,
        timezone: organizations.timezone,
        logoFileId: organizations.logoFileId,
        city: organizations.city,
        language: organizations.language,
        deletedAt: organizations.deletedAt,
        closing: organizations.deletionScheduledFor,
        on: organizationSettings.memberAppEnabled,
        demo: organizations.isDemo,
      })
      .from(organizations)
      .innerJoin(organizationSettings, eq(organizationSettings.organizationId, organizations.id))
      .where(eq(organizations.slug, slug))
      .limit(1),
  );
  if (!org || org.deletedAt || org.closing || !org.on || org.demo) return null;
  return { id: org.id, slug: org.slug, name: org.name, country: org.country, timezone: org.timezone, logoFileId: org.logoFileId, city: org.city, language: org.language };
});

/** Exactly one person in the directory with this email, or (for a phone number) this number. */
async function findPerson(tx: Tx, orgId: string, identifier: string) {
  const live = and(eq(people.organizationId, orgId), isNull(people.deletedAt));
  const cols = { id: people.id, email: people.email, phone: people.phone, firstName: people.firstName, preferredName: people.preferredName };
  if (identifier.includes("@")) {
    const rows = await tx
      .select(cols)
      .from(people)
      .where(and(live, sql`lower(${people.email}) = ${identifier.trim().toLowerCase()}`))
      .limit(2);
    return rows.length === 1 ? { person: rows[0]!, by: "email" as const } : null;
  }
  const digits = identifier.replace(/\D/g, "").slice(-10);
  if (digits.length < 10) return null;
  const rows = await tx
    .select(cols)
    .from(people)
    .where(and(live, sql`right(regexp_replace(coalesce(${people.phone}, ''), '\\D', '', 'g'), 10) = ${digits}`))
    .limit(2);
  return rows.length === 1 ? { person: rows[0]!, by: "phone" as const } : null;
}

const hash = (v: string) => sha256(`member:${v}`);

/**
 * Sends a sign-in code if `identifier` matches someone. Always returns an attempt key, so the page looks
 * the same either way.
 */
export async function requestCode(church: Church, identifier: string): Promise<string> {
  const { ip } = await clientInfo();
  await rateLimit(`member-code:${church.id}:${ip}`, 10, 3600);
  const attemptKey = randomToken(18);
  const found = await runInTenant(church.id, null, (tx) => findPerson(tx, church.id, identifier.slice(0, 200)));
  if (!found) return attemptKey;
  await rateLimit(`member-code-person:${found.person.id}`, 5, 3600);

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const link = randomToken(24);
  const name = found.person.preferredName || found.person.firstName;
  const text = `${code} is your ${church.name} sign-in code. It works for ${CODE_MINUTES} minutes. If you didn't ask for it, ignore this message.`;

  // By phone: WhatsApp if the church has it, else SMS; by email (or if neither is connected): email.
  let channel: "email" | "whatsapp" | "sms" | null = null;
  if (found.by === "phone" && found.person.phone) {
    const to = toWhatsAppNumber(found.person.phone, church.country, church.timezone);
    for (const ch of ["whatsapp", "sms"] as const) {
      if (!to || channel) break;
      const sent = await runInTenant(church.id, null, async (tx) => {
        const r = await resolveProvider(tx, church.id, ch);
        if (!r.provider) return null;
        try {
          await assertWithinLimit(tx, church.id, ch === "sms" ? "smsPerMonth" : "whatsappMessagesPerMonth");
        } catch {
          return null;
        }
        return r.provider;
      }).then(async (provider) => {
        if (!provider) return false;
        const r = await provider.send({ to, body: text });
        if (!r.ok) return false;
        // Counted like any message; the code itself is never stored.
        await runInTenant(church.id, null, (tx) =>
          tx.insert(messages).values({ organizationId: church.id, personId: found.person.id, channel: ch, toAddress: to, body: "Member app sign-in code (hidden)", status: "sent", sentAt: new Date() }),
        );
        return true;
      });
      if (sent) channel = ch;
    }
  }
  if (!channel && found.person.email && emailConfigured()) {
    const r = await sendEmail({
      to: found.person.email,
      subject: `Your ${church.name} sign-in code: ${code}`,
      text: `Hi ${name},\n\n${text}\n\nOr sign in with one tap:\n${appUrl(`/m/${church.slug}/login/link?t=${link}`)}\n\n${church.name}`,
    });
    if (r.delivered) channel = "email";
  }
  if (!channel) return attemptKey;

  await runInTenant(church.id, null, async (tx) => {
    // Only the newest code works.
    await tx.update(memberLoginCodes).set({ usedAt: new Date() }).where(and(eq(memberLoginCodes.personId, found.person.id), isNull(memberLoginCodes.usedAt)));
    await tx.insert(memberLoginCodes).values({
      organizationId: church.id,
      personId: found.person.id,
      attemptKey: hash(attemptKey),
      codeHash: hash(code),
      linkHash: channel === "email" ? hash(link) : null,
      channel,
      expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000),
    });
  });
  return attemptKey;
}

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Checks a code. On success signs the member in and returns true. */
export async function verifyCode(church: Church, attemptKey: string, rawCode: string): Promise<boolean> {
  const code = rawCode.replace(/\D/g, "");
  if (!attemptKey || attemptKey.length > 60 || code.length !== 6) return false;
  const { ip } = await clientInfo();
  await rateLimit(`member-verify:${church.id}:${ip}`, 30, 3600);
  const personId = await runInTenant(church.id, null, async (tx) => {
    const [row] = await tx
      .update(memberLoginCodes)
      .set({ attempts: sql`${memberLoginCodes.attempts} + 1` })
      .where(and(eq(memberLoginCodes.attemptKey, hash(attemptKey)), eq(memberLoginCodes.organizationId, church.id), isNull(memberLoginCodes.usedAt), gt(memberLoginCodes.expiresAt, new Date())))
      .returning();
    if (!row || row.attempts > MAX_ATTEMPTS || !same(row.codeHash, hash(code))) return null;
    await tx.update(memberLoginCodes).set({ usedAt: new Date() }).where(eq(memberLoginCodes.id, row.id));
    return row.personId;
  });
  if (!personId) return false;
  await startSession(church, personId);
  return true;
}

/** The one-tap link from the email. */
export async function verifyLink(church: Church, link: string): Promise<boolean> {
  if (!link || link.length > 60) return false;
  const personId = await runInTenant(church.id, null, async (tx) => {
    const [row] = await tx
      .update(memberLoginCodes)
      .set({ usedAt: new Date() })
      .where(and(eq(memberLoginCodes.linkHash, hash(link)), eq(memberLoginCodes.organizationId, church.id), isNull(memberLoginCodes.usedAt), gt(memberLoginCodes.expiresAt, new Date())))
      .returning({ personId: memberLoginCodes.personId });
    return row?.personId ?? null;
  });
  if (!personId) return false;
  await startSession(church, personId);
  return true;
}

async function startSession(church: Church, personId: string) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * DAY);
  const info = await clientInfo();
  await runInTenant(church.id, null, async (tx) => {
    const [acct] = await tx
      .insert(memberAccounts)
      .values({ organizationId: church.id, personId, lastLoginAt: new Date() })
      .onConflictDoUpdate({ target: memberAccounts.personId, set: { lastLoginAt: new Date() } })
      .returning({ id: memberAccounts.id });
    await tx.insert(memberSessions).values({ id: sha256(token), organizationId: church.id, accountId: acct!.id, expiresAt, userAgent: info.userAgent, ipAddress: info.ip });
  });
  (await cookies()).set(MEMBER_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: cookiePath(church.slug), expires: expiresAt });
}

export type Member = { orgId: string; church: Church; personId: string; accountId: string; name: string };

/** The signed-in member for this church, or null. Memoized per request. */
export const getMember = cache(async (slug: string): Promise<Member | null> => {
  const token = (await cookies()).get(MEMBER_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const church = await memberChurch(slug);
  if (!church) return null;
  const sessionId = sha256(token);
  return runInTenant(church.id, null, async (tx) => {
    const [row] = await tx
      .select({ accountId: memberAccounts.id, personId: people.id, firstName: people.firstName, preferredName: people.preferredName, lastSeenAt: memberSessions.lastSeenAt })
      .from(memberSessions)
      .innerJoin(memberAccounts, eq(memberAccounts.id, memberSessions.accountId))
      .innerJoin(people, eq(people.id, memberAccounts.personId))
      .where(and(eq(memberSessions.id, sessionId), eq(memberSessions.organizationId, church.id), gt(memberSessions.expiresAt, new Date()), isNull(people.deletedAt)))
      .limit(1);
    if (!row) return null;
    if (Date.now() - row.lastSeenAt.getTime() > TOUCH_MS) {
      await tx.update(memberSessions).set({ lastSeenAt: new Date(), expiresAt: new Date(Date.now() + SESSION_DAYS * DAY) }).where(eq(memberSessions.id, sessionId));
    }
    return { orgId: church.id, church, personId: row.personId, accountId: row.accountId, name: row.preferredName || row.firstName };
  });
});

export async function signOutMember(slug: string) {
  const jar = await cookies();
  const token = jar.get(MEMBER_COOKIE)?.value;
  const church = await memberChurch(slug);
  if (token && church) await runInTenant(church.id, null, (tx) => tx.delete(memberSessions).where(eq(memberSessions.id, sha256(token))));
  jar.delete({ name: MEMBER_COOKIE, path: cookiePath(slug) });
}
