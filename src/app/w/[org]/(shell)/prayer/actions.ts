"use server";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/ui/form";
import { act, list, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import * as prayer from "@/server/services/prayer";

const refresh = (slug: string) => {
  revalidatePath(`/w/${slug}/prayer`);
  revalidatePath(`/w/${slug}`, "layout");
};

export async function createPrayerAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "prayer.create");
    const anonymous = str(fd, "anonymous") === "on";
    await prayer.createPrayer(ctx, {
      body: str(fd, "body"),
      category: str(fd, "category") || "general",
      urgency: (str(fd, "urgency") || "normal") as "normal",
      visibility: anonymous ? "anonymous" : ((str(fd, "visibility") || "team") as "team"),
      personId: str(fd, "personId") || null,
      submitterName: str(fd, "submitterName") || null,
    });
    return "Prayer request added.";
  });
  refresh(slug);
  return res;
}

export async function prayedAction(slug: string, id: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug);
    await prayer.markPrayed(ctx, id);
  });
  refresh(slug);
  return res;
}

export async function assignPrayerAction(slug: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "prayer.assign");
    await prayer.assignPrayer(ctx, id, list(fd, "userIds"));
    return "Assigned. They've been notified.";
  });
  refresh(slug);
  return res;
}

export async function setStatusAction(slug: string, id: string, status: "praying" | "follow_up" | "closed"): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug);
    await prayer.setPrayerStatus(ctx, id, status);
  });
  refresh(slug);
  return res;
}

export async function answeredAction(slug: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug);
    await prayer.markAnswered(ctx, id, str(fd, "testimony"));
    return "Praise God — marked as answered.";
  });
  refresh(slug);
  return res;
}

export async function visibilityAction(slug: string, id: string, visibility: "private" | "team" | "community" | "anonymous"): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "prayer.manage");
    await prayer.setPrayerVisibility(ctx, id, visibility);
  });
  refresh(slug);
  return res;
}
