"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { ActionState } from "@/components/ui/form";
import { zonedInputToDate } from "@/lib/utils";
import { act, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import * as bc from "@/server/services/broadcasts";
import * as msg from "@/server/services/messaging";
import { processDueJobs } from "@/server/services/worker";

export async function sendMessageAction(slug: string, personId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "messages.send");
    const scheduled = str(fd, "scheduledFor");
    const m = await msg.sendMessage(ctx, {
      personId,
      channel: (str(fd, "channel") || "whatsapp") as "whatsapp",
      body: str(fd, "body"),
      subject: str(fd, "subject") || null,
      templateId: str(fd, "templateId") || null,
      scheduledFor: scheduled ? zonedInputToDate(scheduled, ctx.org.timezone) : null,
    });
    after(() => processDueJobs());
    if (m.status === "not_sent") return { message: `Saved to their history, but not sent: ${m.statusReason}` };
    return m.status === "scheduled" ? "Message scheduled." : "Message queued for delivery.";
  });
  revalidatePath(`/w/${slug}/people/${personId}`);
  revalidatePath(`/w/${slug}/messages`);
  return res;
}

export async function retryMessageAction(slug: string, id: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "messages.send");
    await msg.retryMessage(ctx, id);
    after(() => processDueJobs());
    return "Retrying delivery.";
  });
  revalidatePath(`/w/${slug}/messages`);
  return res;
}

export async function saveTemplateAction(slug: string, id: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "messages.manage");
    await msg.saveTemplate(ctx, id, {
      name: str(fd, "name"),
      category: str(fd, "category"),
      channel: (str(fd, "channel") || "whatsapp") as "whatsapp",
      subject: str(fd, "subject") || null,
      body: str(fd, "body"),
    });
    return "Template saved.";
  });
  revalidatePath(`/w/${slug}/messages`);
  return res;
}

export async function deleteTemplateAction(slug: string, id: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "messages.manage");
    await msg.deleteTemplate(ctx, id);
    return "Template deleted.";
  });
  revalidatePath(`/w/${slug}/messages`);
  return res;
}

/** Records a message the user is sending from their own WhatsApp (the browser opens wa.me itself). */
export async function logWhatsAppAction(slug: string, personId: string, body: string, templateId: string | null): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "messages.send");
    await msg.logManualWhatsApp(ctx, { personId, body, templateId });
    return "Saved to their message history.";
  });
  revalidatePath(`/w/${slug}/people/${personId}`);
  revalidatePath(`/w/${slug}/messages`);
  return res;
}

/* ─────────────────────────── Broadcasts ─────────────────────────── */

function audienceFrom(fd: FormData) {
  return {
    statuses: fd.getAll("status").map(String).filter(Boolean) as ("visitor" | "regular" | "member" | "inactive")[],
    groupId: str(fd, "groupId") || null,
    tag: str(fd, "tag") || null,
    ministry: str(fd, "ministry") || null,
  };
}

/** Live recipient count for the broadcast composer. */
export async function previewBroadcastAction(slug: string, fd: FormData) {
  try {
    const ctx = await requireOrg(slug, "messages.manage");
    return { ok: true as const, ...(await bc.previewBroadcast(ctx, { channel: (str(fd, "channel") || "whatsapp") as "whatsapp", audience: audienceFrom(fd), body: str(fd, "body") })) };
  } catch {
    return { ok: false as const };
  }
}

export async function createBroadcastAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  let id: string | null = null;
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "messages.manage");
    const b = await bc.createBroadcast(ctx, {
      name: str(fd, "name"),
      channel: (str(fd, "channel") || "whatsapp") as "whatsapp",
      body: str(fd, "body"),
      subject: str(fd, "subject") || null,
      templateId: str(fd, "templateId") || null,
      audience: audienceFrom(fd),
    });
    id = b.id;
    if (b.automatic) after(() => processDueJobs());
  });
  if (res?.error || !id) return res;
  revalidatePath(`/w/${slug}/messages`);
  redirect(`/w/${slug}/messages/broadcasts/${id}`);
}

export async function markBroadcastSentAction(slug: string, broadcastId: string, personId: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "messages.send");
    await bc.markBroadcastSent(ctx, broadcastId, personId);
  });
  revalidatePath(`/w/${slug}/messages/broadcasts/${broadcastId}`);
  return res;
}
