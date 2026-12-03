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
import { clientInfo, createSession, destroyAllSessions, destroyCurrentSession, getSessionUser } from "@/server/auth/session";
import { consumeToken, issueToken } from "@/server/auth/tokens";
import { db, runAsSystem } from "@/server/db";
import { auditLogs, organizationMemberships, users } from "@/server/db/schema";
import { appUrl, sendEmail } from "@/server/email";
import { UnauthorizedError, ValidationError } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";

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
    await rateLimit(`login:email:${parsed.data.email}`, 8, 900);
    const [u] = await db().select().from(users).where(eq(users.email, parsed.data.email)).limit(1);
    const ok = await verifyPassword(parsed.data.password, u?.passwordHash ?? (await getDummyHash()));
    if (!u || !ok) throw new ValidationError("That email and password don't match. Try again or reset your password.");
    await createSession(u.id);
    await db().update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, u.id));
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
          ms.map((m) => ({ organizationId: m.orgId, actorId: u.id, action: "user.login", summary: `${u.name} signed in`, ipAddress: ip })),
        );
      }
    });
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
    await db().update(users).set({ passwordHash: await hashPassword(pw.data) }).where(eq(users.id, userId));
    await destroyAllSessions(userId);
    await createSession(userId);
  });
  if (res?.error) return res;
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
