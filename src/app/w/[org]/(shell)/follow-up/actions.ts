"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { ActionState } from "@/components/ui/form";
import { act, bool, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import { zonedInputToDate } from "@/lib/utils";
import * as fu from "@/server/services/followup";
import { processDueJobs } from "@/server/services/worker";

const refresh = (slug: string, personId?: string) => {
  revalidatePath(`/w/${slug}/follow-up`);
  revalidatePath(`/w/${slug}`, "layout");
  if (personId) revalidatePath(`/w/${slug}/people/${personId}`);
};

export async function addVisitorAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "followup.create");
    const r = await fu.createVisitor(ctx, {
      firstName: str(fd, "firstName"),
      lastName: str(fd, "lastName"),
      email: str(fd, "email"),
      phone: str(fd, "phone"),
      visitDate: str(fd, "visitDate") || undefined,
      source: (str(fd, "source") || "manual") as "manual",
      howHeard: str(fd, "howHeard"),
      wantsContact: bool(fd, "wantsContact"),
      wantsGroup: bool(fd, "wantsGroup"),
      whatsappOptIn: bool(fd, "whatsappOptIn"),
      assignedToId: str(fd, "assignedToId") || null,
      notes: str(fd, "notes"),
    });
    after(() => processDueJobs());
    return { message: r.existing ? "Welcome back — we matched this visitor to an existing person." : "Visitor added. Their journey has started.", data: r };
  });
  refresh(slug);
  return res;
}

export async function moveStageAction(slug: string, followUpId: string, personId: string, stageId: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "followup.edit");
    await fu.moveStage(ctx, followUpId, stageId);
  });
  refresh(slug, personId);
  return res;
}

export async function assignFollowUpAction(slug: string, followUpId: string, personId: string, userId: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "followup.assign");
    await fu.assignFollowUp(ctx, followUpId, userId);
    return "Reassigned.";
  });
  refresh(slug, personId);
  return res;
}

export async function completeTaskAction(slug: string, taskId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "followup.complete");
    const next = Number(str(fd, "nextInDays")) || null;
    const result = str(fd, "result") || null;
    const r = await fu.completeTask(ctx, taskId, { outcome: str(fd, "outcome"), result, advance: bool(fd, "advance"), nextInDays: next });
    refresh(slug, r.personId);
    return r.nextTaskId ? "Saved. The next try is on your list." : "Follow-up completed. Thank you for reaching out.";
  });
  return res;
}

export async function rescheduleTaskAction(slug: string, taskId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "followup.edit");
    await fu.rescheduleTask(ctx, taskId, zonedInputToDate(str(fd, "dueAt"), ctx.org.timezone) ?? new Date(Number.NaN));
    return "Rescheduled.";
  });
  refresh(slug);
  return res;
}

export async function cancelTaskAction(slug: string, taskId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "followup.edit");
    const r = await fu.cancelTask(ctx, taskId, str(fd, "reason") || null);
    refresh(slug, r.personId);
    return "Follow-up cancelled.";
  });
  return res;
}

export async function reassignTaskAction(slug: string, taskId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "followup.assign");
    await fu.reassignTask(ctx, taskId, str(fd, "userId"));
    return "Reassigned.";
  });
  refresh(slug);
  return res;
}

export async function createTaskAction(slug: string, personId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "followup.create");
    await fu.createTask(ctx, {
      personId,
      title: str(fd, "title"),
      method: (str(fd, "method") || "whatsapp") as "whatsapp",
      dueAt: zonedInputToDate(str(fd, "dueAt"), ctx.org.timezone) ?? str(fd, "dueAt"),
      assignedToId: str(fd, "assignedToId") || null,
    });
    return "Task created.";
  });
  refresh(slug, personId);
  return res;
}

export async function assignAllUnassignedAction(slug: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "followup.assign");
    const n = await fu.assignAllUnassigned(ctx);
    return n ? `Assigned ${n} ${n === 1 ? "person" : "people"} to the follow-up team.` : "Everyone already has a follow-up person.";
  });
  refresh(slug);
  return res;
}
