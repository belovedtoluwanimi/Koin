"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { THEME_COOKIE } from "@/lib/theme";
import { z } from "zod";
import type { ActionState } from "@/components/ui/form";
import { act, safeNext, str } from "@/server/action";
import { getDummyHash, hashPassword, verifyPassword } from "@/server/auth/crypto";
import { clientInfo, completePendingSession, createSession, destroyAllSessions, destroyCurrentSession, getPendingSession, getSessionUser } from "@/server/auth/session";
import { consumeToken, issueToken } from "@/server/auth/tokens";
import { db, runAsSystem } from "@/server/db";
import { auditLogs, organizationMemberships, users } from "@/server/db/schema";
import { appUrl, sendEmail } from "@/server/email";
import { UnauthorizedError, ValidationError } from "@/server/errors";
import { countInWindow, rateLimit } from "@/server/rate-limit";
import { noteSignIn, rememberDevice, verifySecondFactor, warnTwoFactorFailures } from "@/server/services/security";

const password = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(200)
  .refine((v) => /[a-zA-Z]/.test(v) && /[0-9\W]/.test(v), "Mix letters with numbers or symbols");
const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address")).pipe(z.string().max(200));

async function sendVerification(userId: string, to: string, name: string) {
  const token = await issueToken(userId, "email_verification");
  return sendEmail({
    to,
    subject: "Confirm your email for KOIN",
    text: `Hi ${name},\n\nConfirm your email address to finish setting up KOIN:\n${appUrl(`/verify-email?token=${token}`)}\n\nThis link expires in 48 hours.`,
  });
}

export async function signUpAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const next = safeNext(str(fd, "next"), "/onboarding");
  const res = await act(async () => {
    const { ip } = await clientInfo();
    await rateLimit(`signup:${ip}`, 10, 3600);
    const input = z
      .object({ name: z.string().trim().min(2, "Tell us your name").max(80), email, password })
      .parse({ name: str(fd, "name"), email: str(fd, "email"), password: str(fd, "password") });
    const [existing] = await db().select({ id: users.id }).from(users).where(eq(users.email, input.email));
    if (existing) throw new ValidationError("An account with this email already exists. Try signing in instead.", { email: ["Already registered"] });
    const [u] = await db()
      .insert(users)
      .values({ name: input.name, email: input.email, passwordHash: await hashPassword(input.password) })
      .returning({ id: users.id });
    await createSession(u!.id);
    await rememberDevice(u!.id, await clientInfo());
    await sendVerification(u!.id, input.email, input.name);
  });
  if (res?.error) return res;
  redirect(next);
}

export async function signInAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const next = safeNext(str(fd, "next"));
  const res = await act(async () => {
    const { ip } = await clientInfo();
    const parsed = z.object({ email, password: z.string().min(1).max(200) }).safeParse({ email: str(fd, "email"), password: str(fd, "password") });
    if (!parsed.success) throw new ValidationError("Enter your email and password.");
    await rateLimit(`login:ip:${ip}`, 30, 900);
    // Per email from this address (so a stranger can't lock someone out from elsewhere), with a
    // looser overall cap per email against attempts spread over many addresses.
    await rateLimit(`login:email-ip:${parsed.data.email}:${ip}`, 8, 900);
    await rateLimit(`login:email:${parsed.data.email}`, 60, 3600);
    const [u] = await db().select().from(users).where(eq(users.email, parsed.data.email)).limit(1);
    const ok = await verifyPassword(parsed.data.password, u?.passwordHash ?? (await getDummyHash()));
    if (!u || !ok) throw new ValidationError("That email and password don't match. Try again or reset your password.");
    if (u.totpEnabledAt) {
      // Password is right; the session only becomes real once the two-step code is entered.
      await createSession(u.id, { pending: true });
      return { data: "two_factor" };
    }
    await createSession(u.id);
    await finishSignIn(u.id);
  });
  if (res?.error) return res;
  if (res?.data === "two_factor") redirect(`/login/verify?next=${encodeURIComponent(next)}`);
  redirect(next);
}

/** Everything that happens once someone is fully signed in. */
async function finishSignIn(userId: string, how = "signed in") {
  const info = await clientInfo();
  const [u] = await db().update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userId)).returning();
  if (!u) return;
  // Restore the saved appearance preference on this device.
  (await cookies()).set(THEME_COOKIE, u.theme, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  // Record the sign-in in the audit log of every church the user belongs to.
  await runAsSystem(async (tx) => {
    const ms = await tx
      .select({ orgId: organizationMemberships.organizationId })
      .from(organizationMemberships)
      .where(eq(organizationMemberships.userId, u.id));
    if (ms.length) {
      await tx.insert(auditLogs).values(
        ms.map((m) => ({ organizationId: m.orgId, actorId: u.id, action: "user.login", summary: `${u.name} ${how}`, ipAddress: info.ip })),
      );
    }
  });
  await noteSignIn(u.id, info);
}

/** Second step of sign-in: the code from an authenticator app, or a backup code. */
export async function verifyTwoFactorAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const next = safeNext(str(fd, "next"));
  const res = await act(async () => {
    const pending = await getPendingSession();
    if (!pending) throw new ValidationError("Your sign-in took too long. Please enter your password again.");
    await rateLimit(`2fa:${pending.userId}`, 8, 900);
    // At most 20 wrong codes a day, then wait: guessing a 6-digit code needs far more.
    await rateLimit(`2fa:day:${pending.userId}`, 20, 86_400);
    const how = await verifySecondFactor(pending.userId, str(fd, "code"));
    if (!how) {
      // The password was right, so tell the account owner after a few wrong codes (once an hour).
      if ((await countInWindow(`2fa-fail:${pending.userId}`, 3600)) === 5) await warnTwoFactorFailures(pending.userId, await clientInfo()).catch(() => undefined);
    }
    if (!how) throw new ValidationError("That code didn't work. Use the newest code from your app, or one of your backup codes.", { code: ["Code didn't work"] });
    await completePendingSession(pending.sessionId);
    await finishSignIn(pending.userId, how === "backup" ? "signed in with a backup code" : "signed in with two-step verification");
  });
  if (res?.error) return res;
  redirect(next);
}

export async function signOutAction() {
  await destroyCurrentSession();
  redirect("/login");
}

export async function requestResetAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { ip } = await clientInfo();
    await rateLimit(`reset:${ip}`, 10, 3600);
    const parsed = email.safeParse(str(fd, "email"));
    if (!parsed.success) throw new ValidationError("Enter a valid email address.");
    await rateLimit(`reset:email:${parsed.data}`, 3, 3600);
    const [u] = await db().select().from(users).where(eq(users.email, parsed.data)).limit(1);
    if (u) {
      const token = await issueToken(u.id, "password_reset");
      await sendEmail({
        to: u.email,
        subject: "Reset your KOIN password",
        text: `Hi ${u.name},\n\nUse this link to choose a new password:\n${appUrl(`/reset-password?token=${token}`)}\n\nThe link expires in 1 hour. If you didn't ask for this, you can ignore this email.`,
      });
    }
    // Same response whether or not the account exists (no account enumeration).
    return "If an account exists for that email, a reset link is on its way.";
  });
}

export async function resetPasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const { ip } = await clientInfo();
    await rateLimit(`reset-confirm:${ip}`, 20, 3600);
    const pw = password.safeParse(str(fd, "password"));
    if (!pw.success) throw new ValidationError(pw.error.issues[0]!.message, { password: [pw.error.issues[0]!.message] });
    const userId = await consumeToken(str(fd, "token"), "password_reset");
    if (!userId) throw new ValidationError("This reset link has expired or was already used. Request a new one.");
    const [u] = await db().update(users).set({ passwordHash: await hashPassword(pw.data) }).where(eq(users.id, userId)).returning();
    await destroyAllSessions(userId);
    // A reset link proves access to the email, not to the authenticator: still ask for the code.
    if (u?.totpEnabledAt) {
      await createSession(userId, { pending: true });
      return { data: "two_factor" };
    }
    await createSession(userId);
    await finishSignIn(userId, "signed in after resetting their password");
  });
  if (res?.error) return res;
  if (res?.data === "two_factor") redirect("/login/verify?next=/app");
  redirect("/app");
}

export async function verifyEmailAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const userId = await consumeToken(str(fd, "token"), "email_verification");
    if (!userId) throw new ValidationError("This verification link has expired or was already used.");
    await db().update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, userId));
  });
  if (res?.error) return res;
  redirect("/app?verified=1");
}

export async function resendVerificationAction(): Promise<ActionState> {
  return act(async () => {
    const user = await getSessionUser();
    if (!user) throw new UnauthorizedError();
    if (user.emailVerified) return "Your email is already confirmed.";
    await rateLimit(`verify-resend-cooldown:${user.id}`, 1, 60);
    await rateLimit(`verify-resend:${user.id}`, 5, 3600);
    const sent = await sendVerification(user.id, user.email, user.name);
    if (!sent.delivered) throw new ValidationError("We couldn't send the email just now. Please try again in a few minutes.");
    return `We sent a new link to ${user.email}. Check your inbox and spam folder.`;
  });
}

export async function updateProfileAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const user = await getSessionUser();
    if (!user) throw new UnauthorizedError();
    const name = z.string().trim().min(2, "Enter your name").max(80).parse(str(fd, "name"));
    await db().update(users).set({ name }).where(eq(users.id, user.id));
    // Your name shows in the sidebar, greetings and team lists across every workspace.
    revalidatePath("/", "layout");
    return "Profile updated.";
  });
}

export async function changePasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const user = await getSessionUser();
    if (!user) throw new UnauthorizedError();
    await rateLimit(`pw-change:${user.id}`, 10, 3600);
    const [u] = await db().select().from(users).where(eq(users.id, user.id));
    if (!u || !(await verifyPassword(str(fd, "current"), u.passwordHash))) {
      throw new ValidationError("Your current password isn't right.", { current: ["Incorrect password"] });
    }
    const pw = password.safeParse(str(fd, "password"));
    if (!pw.success) throw new ValidationError(pw.error.issues[0]!.message, { password: [pw.error.issues[0]!.message] });
    await db().update(users).set({ passwordHash: await hashPassword(pw.data) }).where(eq(users.id, user.id));
    await destroyAllSessions(user.id);
    await createSession(user.id);
    return "Password updated. Other devices have been signed out.";
  });
}
