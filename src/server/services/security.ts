import "server-only";
import { and, desc, eq, gt, inArray, isNull, ne } from "drizzle-orm";
import QRCode from "qrcode";
import { describeDevice } from "@/lib/device";
import { generateBackupCodes, generateTotpSecret, normalizeBackupCode, otpauthUrl, verifyTotp } from "@/lib/totp";
import { sha256, verifyPassword } from "@/server/auth/crypto";
import type { SessionUser } from "@/server/auth/session";
import type { OrgContext } from "@/server/authz/context";
import { db, runAsSystem } from "@/server/db";
import { auditLogs, organizationMemberships, organizationSettings, roles, sessions, users } from "@/server/db/schema";
import { appUrl, sendEmail } from "@/server/email";
import { decryptJson, encryptJson } from "@/server/encryption";
import { ValidationError } from "@/server/errors";
import { audit } from "./audit";

/* ───────────────────────── Church policy ───────────────────────── */

export const TWO_FACTOR_POLICIES = ["off", "leaders", "everyone"] as const;
export type TwoFactorPolicy = (typeof TWO_FACTOR_POLICIES)[number];
export const IDLE_TIMEOUTS = [null, 30, 60, 240, 480, 1440] as const;

export type ChurchSecurity = { requireTwoFactor: TwoFactorPolicy; idleTimeoutMinutes: number | null };

export function twoFactorRequired(policy: TwoFactorPolicy, leader: boolean) {
  return policy === "everyone" || (policy === "leaders" && leader);
}

export function idleLabel(minutes: number | null) {
  if (!minutes) return "Never";
  if (minutes < 60) return `${minutes} minutes`;
  if (minutes === 60) return "1 hour";
  if (minutes < 1440) return `${minutes / 60} hours`;
  return "24 hours";
}

export async function updateChurchSecurity(ctx: OrgContext, input: { requireTwoFactor: string; idleTimeoutMinutes: string }) {
  ctx.require("users.manage");
  const policy = input.requireTwoFactor as TwoFactorPolicy;
  if (!TWO_FACTOR_POLICIES.includes(policy)) throw new ValidationError("Choose who must use two-step verification.");
  const idle = input.idleTimeoutMinutes === "" ? null : Number(input.idleTimeoutMinutes);
  if (!(IDLE_TIMEOUTS as readonly (number | null)[]).includes(idle)) throw new ValidationError("Choose when to sign people out.");
  if (policy !== "off" && !ctx.user.twoFactor) {
    throw new ValidationError("Turn on two-step verification for your own account first, so you can't lock yourself out.");
  }
  await ctx.run(async (tx) => {
    await tx
      .insert(organizationSettings)
      .values({ organizationId: ctx.orgId, requireTwoFactor: policy, idleTimeoutMinutes: idle })
      .onConflictDoUpdate({ target: organizationSettings.organizationId, set: { requireTwoFactor: policy, idleTimeoutMinutes: idle } });
    const who = policy === "off" ? "no one" : policy === "leaders" ? "owners and administrators" : "everyone";
    await audit(tx, ctx, {
      action: "security.settings",
      summary: `${ctx.user.name} set two-step verification as required for ${who}, and automatic sign-out after ${idleLabel(idle).toLowerCase()} of inactivity`,
      metadata: { requireTwoFactor: policy, idleTimeoutMinutes: idle },
    });
  });
}

/** Everyone on the team, with whether they use two-step verification. */
export async function teamSecurity(ctx: OrgContext) {
  ctx.require("users.manage");
  const members = await ctx.run((tx) =>
    tx
      .select({
        userId: organizationMemberships.userId,
        roleName: roles.name,
        isOwner: roles.isOwner,
        lastActiveAt: organizationMemberships.lastActiveAt,
      })
      .from(organizationMemberships)
      .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
      .where(and(eq(organizationMemberships.organizationId, ctx.orgId), eq(organizationMemberships.status, "active"))),
  );
  if (!members.length) return [];
  const people = await db()
    .select({ id: users.id, name: users.name, email: users.email, totpEnabledAt: users.totpEnabledAt })
    .from(users)
    .where(
      inArray(
        users.id,
        members.map((m) => m.userId!).filter(Boolean),
      ),
    );
  const byId = new Map(people.map((p) => [p.id, p]));
  return members
    .map((m) => {
      const u = byId.get(m.userId!);
      return u ? { ...m, name: u.name, email: u.email, twoFactor: !!u.totpEnabledAt } : null;
    })
    .filter((m): m is NonNullable<typeof m> => !!m)
    .sort((a, b) => Number(b.isOwner) - Number(a.isOwner) || a.name.localeCompare(b.name));
}

/* ─────────────────────── Two-step verification ─────────────────────── */

async function loadUser(userId: string) {
  const [u] = await db().select().from(users).where(eq(users.id, userId)).limit(1);
  if (!u) throw new ValidationError("Account not found.");
  return u;
}

async function confirmPassword(userId: string, password: string) {
  const u = await loadUser(userId);
  if (!password || !(await verifyPassword(password, u.passwordHash))) {
    throw new ValidationError("That password isn't right.", { password: ["Incorrect password"] });
  }
  return u;
}

/** Step 1: a new secret and its QR code. Not active until confirmed with a code. */
export async function beginTwoFactorSetup(user: SessionUser) {
  const u = await loadUser(user.id);
  if (u.totpEnabledAt) throw new ValidationError("Two-step verification is already on.");
  const secret = generateTotpSecret();
  await db().update(users).set({ totpSecret: encryptJson(secret), totpLastStep: null }).where(eq(users.id, user.id));
  const url = otpauthUrl(secret, u.email);
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 220, color: { dark: "#0F1412", light: "#FFFFFF" } });
  return { secret: secret.replace(/(.{4})/g, "$1 ").trim(), qr };
}

/** Step 2: the first code proves the app is set up. Returns the backup codes (shown once). */
export async function confirmTwoFactorSetup(user: SessionUser, code: string) {
  const u = await loadUser(user.id);
  if (u.totpEnabledAt) throw new ValidationError("Two-step verification is already on.");
  if (!u.totpSecret) throw new ValidationError("Start again: scan the QR code first.");
  const step = verifyTotp(decryptJson<string>(u.totpSecret), code, null);
  if (step === null) throw new ValidationError("That code didn't match. Check your phone's time is automatic and use the newest code.", { code: ["Code didn't match"] });
  const backup = generateBackupCodes();
  await db()
    .update(users)
    .set({ totpEnabledAt: new Date(), totpLastStep: step, backupCodes: backup.map((c) => sha256(normalizeBackupCode(c))) })
    .where(eq(users.id, user.id));
  await recordForAllChurches(user.id, "security.2fa_on", `${u.name} turned on two-step verification`);
  await notify(u.email, u.name, "Two-step verification is on", "Two-step verification is now on for your KOIN account. From now on, signing in needs your password and a code from your authenticator app.");
  return backup;
}

export async function disableTwoFactor(user: SessionUser, password: string) {
  const u = await confirmPassword(user.id, password);
  if (!u.totpEnabledAt) return;
  await db().update(users).set({ totpSecret: null, totpEnabledAt: null, totpLastStep: null, backupCodes: [] }).where(eq(users.id, user.id));
  await recordForAllChurches(user.id, "security.2fa_off", `${u.name} turned off two-step verification`);
  await notify(
    u.email,
    u.name,
    "Two-step verification was turned off",
    `Two-step verification was turned off for your KOIN account. If this wasn't you, reset your password straight away and sign out every device at ${appUrl("/account/security")}.`,
  );
}

export async function regenerateBackupCodes(user: SessionUser, password: string) {
  const u = await confirmPassword(user.id, password);
  if (!u.totpEnabledAt) throw new ValidationError("Turn on two-step verification first.");
  const backup = generateBackupCodes();
  await db()
    .update(users)
    .set({ backupCodes: backup.map((c) => sha256(normalizeBackupCode(c))) })
    .where(eq(users.id, user.id));
  return backup;
}

/** Checks a sign-in code: an authenticator code, or an unused backup code (which is then used up). */
export async function verifySecondFactor(userId: string, code: string): Promise<"app" | "backup" | null> {
  const u = await loadUser(userId);
  if (!u.totpEnabledAt || !u.totpSecret) return null;
  const digits = code.replace(/\s/g, "");
  if (/^\d{6}$/.test(digits)) {
    const step = verifyTotp(decryptJson<string>(u.totpSecret), digits, u.totpLastStep);
    if (step === null) return null;
    // Only the first request to record this step wins, so a code can't be used twice at once.
    const updated = await db()
      .update(users)
      .set({ totpLastStep: step })
      .where(and(eq(users.id, userId), u.totpLastStep === null ? isNull(users.totpLastStep) : eq(users.totpLastStep, u.totpLastStep)))
      .returning({ id: users.id });
    return updated.length ? "app" : null;
  }
  const hash = sha256(normalizeBackupCode(code));
  if (!u.backupCodes.includes(hash)) return null;
  const remaining = u.backupCodes.filter((h) => h !== hash);
  await db().update(users).set({ backupCodes: remaining }).where(eq(users.id, userId));
  await notify(
    u.email,
    u.name,
    "A backup code was used to sign in",
    `One of your KOIN backup codes was just used to sign in. You have ${remaining.length} left.${remaining.length <= 3 ? ` Make new ones at ${appUrl("/account/security")}.` : ""} If this wasn't you, reset your password straight away.`,
  );
  return "backup";
}

export async function twoFactorStatus(userId: string) {
  const u = await loadUser(userId);
  return { enabled: !!u.totpEnabledAt, enabledAt: u.totpEnabledAt, backupCodesLeft: u.backupCodes.length };
}

/* ───────────────────────── Devices ───────────────────────── */

export async function listDevices(user: SessionUser) {
  const rows = await db()
    .select({ id: sessions.id, userAgent: sessions.userAgent, ipAddress: sessions.ipAddress, lastSeenAt: sessions.lastSeenAt, createdAt: sessions.createdAt })
    .from(sessions)
    .where(and(eq(sessions.userId, user.id), eq(sessions.twoFactorPending, false), gt(sessions.expiresAt, new Date())))
    .orderBy(desc(sessions.lastSeenAt));
  return rows.map((r) => ({
    // The row id is the token's hash; give the browser a shorter, derived handle instead.
    handle: sha256(`device:${r.id}`).slice(0, 24),
    device: describeDevice(r.userAgent),
    ipAddress: r.ipAddress,
    lastSeenAt: r.lastSeenAt,
    createdAt: r.createdAt,
    current: r.id === user.sessionId,
  }));
}

export async function signOutDevice(user: SessionUser, handle: string) {
  const rows = await db().select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, user.id));
  const match = rows.find((r) => sha256(`device:${r.id}`).slice(0, 24) === handle);
  if (!match) throw new ValidationError("That device is already signed out.");
  if (match.id === user.sessionId) throw new ValidationError("To sign out of this device, use Sign out in the menu.");
  await db().delete(sessions).where(and(eq(sessions.id, match.id), eq(sessions.userId, user.id)));
}

export async function signOutOtherDevices(user: SessionUser) {
  if (!user.sessionId) return 0;
  const gone = await db()
    .delete(sessions)
    .where(and(eq(sessions.userId, user.id), ne(sessions.id, user.sessionId)))
    .returning({ id: sessions.id });
  await recordForAllChurches(user.id, "security.signout_all", `${user.name} signed out of all other devices`);
  return gone.length;
}

/* ───────────────────────── Sign-in alerts ───────────────────────── */

/** After a successful sign-in: remember the device, and email the person if it's one we haven't seen. */
export async function noteSignIn(userId: string, info: { userAgent: string | null; ip: string }) {
  const u = await loadUser(userId);
  const device = describeDevice(info.userAgent);
  const key = sha256(`${device}|${info.userAgent ?? ""}`).slice(0, 32);
  if (u.knownDevices.includes(key)) return;
  const known = [key, ...u.knownDevices].slice(0, 20);
  await db().update(users).set({ knownDevices: known }).where(eq(users.id, userId));
  // The very first device (just after sign-up) isn't news.
  if (u.knownDevices.length === 0) return;
  const when = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date());
  await notify(
    u.email,
    u.name,
    "New sign-in to your KOIN account",
    `Your KOIN account was just used to sign in from a new device.\n\nDevice: ${device}\nIP address: ${info.ip}\nTime: ${when} (Lagos time)\n\nIf this was you, there's nothing to do.\n\nIf it wasn't you, reset your password now at ${appUrl("/forgot-password")}, then sign out every other device at ${appUrl("/account/security")}.`,
  );
}

/** Someone keeps getting the two-step code wrong: they have the password, so the owner should know. */
export async function warnTwoFactorFailures(userId: string, info: { userAgent: string | null; ip: string }) {
  const u = await loadUser(userId);
  await notify(
    u.email,
    u.name,
    "Someone is trying to sign in to your KOIN account",
    `Someone entered your KOIN password correctly but got the two-step code wrong several times.\n\nDevice: ${describeDevice(info.userAgent)}\nIP address: ${info.ip}\n\nIf this wasn't you, your password is known to someone else: change it now at ${appUrl("/forgot-password")} and sign out every other device at ${appUrl("/account/security")}.`,
  );
}

/** Remember the device someone signs up on, so their next sign-in from it isn't reported as new. */
export async function rememberDevice(userId: string, info: { userAgent: string | null }) {
  const key = sha256(`${describeDevice(info.userAgent)}|${info.userAgent ?? ""}`).slice(0, 32);
  await db().update(users).set({ knownDevices: [key] }).where(eq(users.id, userId));
}

/* ───────────────────────── Helpers ───────────────────────── */

async function notify(to: string, name: string, subject: string, body: string) {
  await sendEmail({ to, subject, text: `Hi ${name.split(" ")[0]},\n\n${body}\n\n— The KOIN team` });
}

/** Security changes to a person's account appear in the audit log of every church they belong to. */
async function recordForAllChurches(userId: string, action: string, summary: string) {
  await runAsSystem(async (tx) => {
    const ms = await tx
      .select({ orgId: organizationMemberships.organizationId })
      .from(organizationMemberships)
      .where(and(eq(organizationMemberships.userId, userId), eq(organizationMemberships.status, "active")));
    if (ms.length) await tx.insert(auditLogs).values(ms.map((m) => ({ organizationId: m.orgId, actorId: userId, action, summary })));
  });
}
