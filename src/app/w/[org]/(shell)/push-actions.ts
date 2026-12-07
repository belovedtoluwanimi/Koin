"use server";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/ui/form";
import { act } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import { rateLimit } from "@/server/rate-limit";
import * as push from "@/server/services/push";

/** Push notifications for the signed-in team member's devices. */

export async function enablePushAction(slug: string, subscription: unknown, label: string): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slug);
    await rateLimit(`push-enable:${ctx.userId}`, 20, 3600);
    await push.addPushDevice(ctx, { ...(subscription as object), label });
    revalidatePath(`/w/${slug}/account`);
    return "Notifications are on for this device.";
  });
}

export async function disablePushAction(slug: string, endpoint: string): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slug);
    await push.removePushDevice(ctx, { endpoint });
    revalidatePath(`/w/${slug}/account`);
    return "Notifications are off for this device.";
  });
}

export async function removePushDeviceAction(slug: string, id: string): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slug);
    await push.removePushDevice(ctx, { id });
    revalidatePath(`/w/${slug}/account`);
    return "Device removed. It won't get notifications any more.";
  });
}

export async function testPushAction(slug: string, endpoint?: string): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slug);
    await rateLimit(`push-test:${ctx.userId}`, 10, 3600);
    await push.sendTestPush(ctx, endpoint);
    return "Test sent. It should appear in a few seconds.";
  });
}
