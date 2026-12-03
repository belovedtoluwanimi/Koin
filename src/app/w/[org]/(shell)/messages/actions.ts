"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { ActionState } from "@/components/ui/form";
import { act, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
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
      scheduledFor: scheduled ? new Date(scheduled) : null,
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
