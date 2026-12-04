"use server";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/ui/form";
import { act, str } from "@/server/action";
import { getSessionUser } from "@/server/auth/session";
import { UnauthorizedError } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";
import * as security from "@/server/services/security";

async function me() {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError();
  return user;
}

export async function beginTwoFactorAction(): Promise<ActionState> {
  return act(async () => {
    const user = await me();
    await rateLimit(`2fa-setup:${user.id}`, 10, 3600);
    return { data: await security.beginTwoFactorSetup(user) };
  });
}

export async function confirmTwoFactorAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const user = await me();
    await rateLimit(`2fa-confirm:${user.id}`, 10, 900);
    const codes = await security.confirmTwoFactorSetup(user, str(fd, "code"));
    return { message: "Two-step verification is on.", data: { codes } };
  });
}

export async function disableTwoFactorAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const user = await me();
    await rateLimit(`2fa-off:${user.id}`, 10, 3600);
    await security.disableTwoFactor(user, str(fd, "password"));
    return "Two-step verification is off.";
  });
  revalidatePath("/account/security");
  return res;
}

export async function regenerateCodesAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const user = await me();
    await rateLimit(`2fa-codes:${user.id}`, 10, 3600);
    const codes = await security.regenerateBackupCodes(user, str(fd, "password"));
    return { message: "New backup codes made. Your old ones no longer work.", data: { codes } };
  });
}

export async function signOutDeviceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const user = await me();
    await security.signOutDevice(user, str(fd, "device"));
    return "That device has been signed out.";
  });
  revalidatePath("/account/security");
  return res;
}

export async function signOutOthersAction(): Promise<ActionState> {
  const res = await act(async () => {
    const user = await me();
    const n = await security.signOutOtherDevices(user);
    return n ? `Signed out of ${n} other device${n === 1 ? "" : "s"}.` : "No other devices were signed in.";
  });
  revalidatePath("/account/security");
  return res;
}
