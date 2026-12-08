"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { ActionState } from "@/components/ui/form";
import { act, bool, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import * as ann from "@/server/services/announcements";
import { previewBroadcast } from "@/server/services/broadcasts";
import { processDueJobs } from "@/server/services/worker";

function audienceFrom(fd: FormData) {
  return {
    statuses: fd.getAll("status").map(String).filter(Boolean) as ("visitor" | "regular" | "member" | "inactive")[],
    groupId: str(fd, "groupId") || null,
    tag: str(fd, "tag") || null,
    ministry: null,
  };
}

/** Live count of members who'll get it on WhatsApp. */
export async function previewAnnouncementAction(slug: string, fd: FormData) {
  try {
    const ctx = await requireOrg(slug, "messages.manage");
    return { ok: true as const, ...(await previewBroadcast(ctx, { channel: "whatsapp", audience: audienceFrom(fd), body: str(fd, "body") })) };
  } catch {
    return { ok: false as const };
  }
}

export async function createAnnouncementAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  let next: string | null = null;
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "announcements.manage");
    const whatsapp = bool(fd, "whatsapp");
    const image = fd.get("image");
    const r = await ann.createAnnouncement(
      ctx,
      {
        title: str(fd, "title"),
        body: str(fd, "body"),
        linkUrl: str(fd, "linkUrl"),
        linkLabel: str(fd, "linkLabel"),
        teamAudience: (str(fd, "teamAudience") || "everyone") as "everyone",
        important: bool(fd, "important"),
        pinned: bool(fd, "pinned"),
        whatsapp,
        memberApp: bool(fd, "memberApp"),
        audience: whatsapp ? audienceFrom(fd) : undefined,
      },
      image instanceof File ? image : null,
    );
    if (r.broadcast?.automatic) after(() => processDueJobs());
    // Without WhatsApp Business, the broadcast page is where each message is sent with a tap.
    next = r.broadcast && !r.broadcast.automatic ? `/w/${slug}/messages/broadcasts/${r.broadcast.id}` : `/w/${slug}/announcements?posted=${r.id}`;
  });
  if (res?.error || !next) return res;
  revalidatePath(`/w/${slug}`, "layout");
  redirect(next);
}

export async function pinAnnouncementAction(slug: string, id: string, pinned: boolean): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "announcements.manage");
    await ann.setPinned(ctx, id, pinned);
    return pinned ? "Pinned to the top." : "Unpinned.";
  });
  revalidatePath(`/w/${slug}/announcements`);
  return res;
}

export async function deleteAnnouncementAction(slug: string, id: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "announcements.manage");
    await ann.deleteAnnouncement(ctx, id);
    return "Announcement removed.";
  });
  revalidatePath(`/w/${slug}/announcements`);
  return res;
}
