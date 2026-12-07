"use server";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/ui/form";
import { act } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import { bringBackAttention, setAttentionAside } from "@/server/services/attention";

export async function setAttentionAsideAction(slug: string, key: string, mode: "handled" | "snoozed"): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug);
    await setAttentionAside(ctx, key, mode === "snoozed" ? "snoozed" : "handled");
    return mode === "snoozed" ? "Snoozed for a week." : "Marked as handled. It comes back if something new turns up.";
  });
  revalidatePath(`/w/${slug}`);
  return res;
}

export async function bringBackAttentionAction(slug: string, key: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug);
    await bringBackAttention(ctx, key);
    return "Back on your list.";
  });
  revalidatePath(`/w/${slug}`);
  return res;
}
