"use server";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/ui/form";
import type { BillingInterval } from "@/lib/plans";
import { act, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import * as billing from "@/server/services/billing";

const refresh = (slug: string) => revalidatePath(`/w/${slug}`, "layout");

/**
 * Starts a payment from KOIN's checkout page. Returns the access code for Paystack's pop-up,
 * and the full-page checkout URL in case the pop-up can't load.
 */
export async function startPaymentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(str(fd, "slug"), "billing.manage");
    const r = await billing.startCheckout(ctx, str(fd, "plan"), str(fd, "interval") as BillingInterval);
    return { data: r };
  });
}

export async function autoRenewAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(str(fd, "slug"), "billing.manage");
    const on = str(fd, "renew") === "on";
    await billing.setAutoRenew(ctx, on);
    refresh(ctx.org.slug);
    return on ? "Automatic renewal is on." : "Automatic renewal is off. Your plan runs until the end of the period.";
  });
}

export async function removeCardAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(str(fd, "slug"), "billing.manage");
    await billing.removeCard(ctx);
    refresh(ctx.org.slug);
    return "Card removed. You'll get a reminder to pay before your plan ends.";
  });
}

export async function switchToFreeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(str(fd, "slug"), "billing.manage");
    const when = await billing.switchToFree(ctx);
    refresh(ctx.org.slug);
    return when === "now" ? "You're on the Free plan." : "You'll move to the Free plan when your paid period ends.";
  });
}

export async function applyPilotAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(str(fd, "slug"), "billing.manage");
    const code = str(fd, "code").trim().toUpperCase();
    const r = await billing.redeemPromo(ctx.orgId, code, ctx.userId);
    refresh(ctx.org.slug);
    return `Welcome to the pilot! ${r.planName} is free until ${r.freeUntil.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.`;
  });
}
