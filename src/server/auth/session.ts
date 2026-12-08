import "server-only";
import { and, eq, gt } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { db } from "@/server/db";
import { sessions, users } from "@/server/db/schema";
import { randomToken, sha256 } from "./crypto";

export const SESSION_COOKIE = "koin_session";
const SESSION_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  /** Hash of the session token (the sessions row id). */
  sessionId?: string;
  /** Whether this account uses two-step verification. */
  twoFactor?: boolean;
  /** Milliseconds since this session was last used, before this request. */
  idleMs?: number;
  /** A demo persona (/demo): read-only everywhere. */
  isDemo?: boolean;
  /** Interface language they chose, if any. */
  language?: string | null;
};

/** A password-verified session still waiting for its two-step code. */
const PENDING_MINUTES = 10;
/** How often "last active" is refreshed. Bounds the precision of inactivity sign-out. */
const TOUCH_MS = 5 * 60 * 1000;

export async function clientInfo() {
  const h = await headers();
  return {
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown",
    userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
  };
}

/**
 * Creates a session row (storing only the token hash) and sets the cookie.
 * With `pending`, the session only allows entering a two-step code for 10 minutes.
 */
export async function createSession(userId: string, opts: { pending?: boolean } = {}): Promise<void> {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + (opts.pending ? PENDING_MINUTES * 60 * 1000 : SESSION_DAYS * DAY));
  const info = await clientInfo();
  await db()
    .insert(sessions)
    .values({ id: sha256(token), userId, expiresAt, userAgent: info.userAgent, ipAddress: info.ip, twoFactorPending: !!opts.pending });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** Validates the session cookie. Memoized per request. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const sessionId = sha256(token);
  const [row] = await db()
    .select({
      expiresAt: sessions.expiresAt,
      lastSeenAt: sessions.lastSeenAt,
      id: users.id,
      email: users.email,
      name: users.name,
      emailVerifiedAt: users.emailVerifiedAt,
      totpEnabledAt: users.totpEnabledAt,
      isDemo: users.isDemo,
      language: users.language,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sessionId), gt(sessions.expiresAt, new Date()), eq(sessions.twoFactorPending, false)))
    .limit(1);
  if (!row) return null;

  // Sliding expiry: keep "last active" fresh (for inactivity sign-out and the devices list) and extend active sessions.
  const idleMs = Date.now() - row.lastSeenAt.getTime();
  if (idleMs > TOUCH_MS) {
    await db()
      .update(sessions)
      .set({ lastSeenAt: new Date(), expiresAt: new Date(Date.now() + SESSION_DAYS * DAY) })
      .where(eq(sessions.id, sessionId));
  }
  return { id: row.id, email: row.email, name: row.name, emailVerified: !!row.emailVerifiedAt, sessionId, twoFactor: !!row.totpEnabledAt, idleMs, isDemo: row.isDemo, language: row.language };
});

/** The session waiting for a two-step code, if any (the /login/verify page). */
export async function getPendingSession(): Promise<{ sessionId: string; userId: string; email: string; name: string } | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const sessionId = sha256(token);
  const [row] = await db()
    .select({ userId: users.id, email: users.email, name: users.name })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sessionId), gt(sessions.expiresAt, new Date()), eq(sessions.twoFactorPending, true)))
    .limit(1);
  return row ? { sessionId, ...row } : null;
}

/** Turns a pending session into a full one once the two-step code is accepted. */
export async function completePendingSession(sessionId: string): Promise<void> {
  const expiresAt = new Date(Date.now() + SESSION_DAYS * DAY);
  await db().update(sessions).set({ twoFactorPending: false, expiresAt, lastSeenAt: new Date() }).where(eq(sessions.id, sessionId));
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    jar.set(SESSION_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", expires: expiresAt });
  }
}

export async function destroyCurrentSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db().delete(sessions).where(eq(sessions.id, sha256(token)));
  jar.delete(SESSION_COOKIE);
}

/** Signs a user out everywhere (used after password changes/resets). */
export async function destroyAllSessions(userId: string): Promise<void> {
  await db().delete(sessions).where(eq(sessions.userId, userId));
}
