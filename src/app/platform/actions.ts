"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { ActionState } from "@/components/ui/form";
import { act, str } from "@/server/action";
import { getSessionUser } from "@/server/auth/session";
import { ValidationError } from "@/server/errors";
import { createPromo, requirePlatformAdmin, revokePromo } from "@/server/services/billing";
import { checkStorage } from "@/server/storage";
import { createPlatformAnnouncement, deletePlatformAnnouncement, emailPlatformAnnouncement } from "@/server/services/platform-announcements";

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

const bool = (fd: FormData, k: string) => fd.get(k) === "on" || fd.get(k) === "true";

/** A KOIN-wide announcement to every church's team (and optionally by email). */
export async function createPlatformAnnouncementAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const user = await getSessionUser();
    const r = await createPlatformAnnouncement(user, {
      title: str(fd, "title"),
      body: str(fd, "body"),
      linkUrl: str(fd, "linkUrl"),
      linkLabel: str(fd, "linkLabel"),
      audience: str(fd, "audience") as "everyone" | "leaders",
      important: bool(fd, "important"),
      showUntil: str(fd, "showUntil"),
      email: bool(fd, "email"),
    });
    if (r.email.length) after(() => emailPlatformAnnouncement(r.id, r.email).then(() => undefined));
    revalidatePath("/platform/announcements");
    return {
      message: `Posted to ${r.reach.toLocaleString()} ${r.reach === 1 ? "person" : "people"}${r.email.length ? ", and the emails are being sent" : ""}.`,
      data: { posted: r.id },
    };
  });
}

export async function deletePlatformAnnouncementAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    await deletePlatformAnnouncement(await getSessionUser(), str(fd, "id"));
    revalidatePath("/platform/announcements");
    return "Announcement removed. Churches no longer see it.";
  });
}

/** Tries a real upload to file storage and says what happened. */
export async function checkStorageAction(): Promise<ActionState> {
  return act(async () => {
    requirePlatformAdmin(await getSessionUser());
    const r = await checkStorage();
    if (!r.ok) throw new ValidationError(r.message);
    return r.message;
  });
}
