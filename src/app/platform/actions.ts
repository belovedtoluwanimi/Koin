"use server";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/ui/form";
import { act, str } from "@/server/action";
import { getSessionUser } from "@/server/auth/session";
import { createPromo, requirePlatformAdmin, revokePromo } from "@/server/services/billing";

export async function createPilotLinkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const user = await getSessionUser();
    requirePlatformAdmin(user);
    const expires = str(fd, "expiresAt");
    const p = await createPromo(user!.id, {
      label: str(fd, "label"),
      planCode: str(fd, "planCode"),
      freeMonths: Number(str(fd, "freeMonths") || 12),
      maxRedemptions: Number(str(fd, "maxRedemptions") || 1),
      expiresAt: expires ? new Date(`${expires}T23:59:59Z`) : null,
    });
    revalidatePath("/platform");
    return `Link created for ${p.label}.`;
  });
}

export async function revokePilotLinkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    requirePlatformAdmin(await getSessionUser());
    await revokePromo(str(fd, "code"));
    revalidatePath("/platform");
    return "Link switched off.";
  });
}
