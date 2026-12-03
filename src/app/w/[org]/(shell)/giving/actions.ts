"use server";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/ui/form";
import { act, bool, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import * as giving from "@/server/services/giving";

const refresh = (slug: string, personId?: string | null) => {
  revalidatePath(`/w/${slug}/giving`);
  revalidatePath(`/w/${slug}`, "layout");
  if (personId) revalidatePath(`/w/${slug}/people/${personId}`);
};

export async function recordGiftAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const personId = str(fd, "personId") || null;
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "giving.manage");
    await giving.recordDonation(ctx, {
      personId,
      fundId: str(fd, "fundId"),
      amount: str(fd, "amount"),
      currency: (str(fd, "currency") || "NGN") as "NGN",
      method: (str(fd, "method") || "cash") as "cash",
      reference: str(fd, "reference"),
      receivedAt: str(fd, "receivedAt"),
      note: str(fd, "note"),
    });
    return "Gift recorded.";
  });
  refresh(slug, personId);
  return res;
}

export async function recordBatchAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "giving.manage");
    const amounts: Record<string, string> = {};
    for (const [k, v] of fd.entries()) if (k.startsWith("amount_") && typeof v === "string") amounts[k.slice(7)] = v;
    const r = await giving.recordOfferingBatch(ctx, {
      receivedAt: str(fd, "receivedAt"),
      currency: (str(fd, "currency") || "NGN") as "NGN",
      method: (str(fd, "method") || "cash") as "cash",
      note: str(fd, "note"),
      amounts,
    });
    return `Offering recorded across ${r.funds} fund${r.funds === 1 ? "" : "s"}.`;
  });
  refresh(slug);
  return res;
}

export async function saveFundAction(slug: string, id: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "giving.manage");
    await giving.saveFund(ctx, id, { name: str(fd, "name"), description: str(fd, "description"), isActive: id ? bool(fd, "isActive") : true });
    return id ? "Fund updated." : "Fund added.";
  });
  refresh(slug);
  return res;
}

export async function deleteGiftAction(slug: string, id: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "giving.manage");
    await giving.deleteDonation(ctx, id);
    return "Gift deleted.";
  });
  refresh(slug);
  return res;
}
