"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { act, bool, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import { zonedInputToDate } from "@/lib/utils";
import * as care from "@/server/services/care";
import * as appointments from "@/server/services/care-appointments";

const refresh = (slug: string, id?: string) => {
  revalidatePath(`/w/${slug}/care`);
  if (id) revalidatePath(`/w/${slug}/care/${id}`);
  revalidatePath(`/w/${slug}`, "layout");
};

/** A `datetime-local` value, read in the church's time zone (kept as text if invalid, so validation reports it). */
const whenInput = (v: string, timeZone: string) => (v ? (zonedInputToDate(v, timeZone) ?? v) : null);

export async function createCaseAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  let id = "";
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "care.create");
    const c = await care.createCase(ctx, {
      personId: str(fd, "personId"),
      title: str(fd, "title"),
      category: str(fd, "category") as "other",
      priority: (str(fd, "priority") || "normal") as "normal",
      assignedToId: str(fd, "assignedToId") || null,
      nextAction: str(fd, "nextAction") || null,
      nextActionAt: whenInput(str(fd, "nextActionAt"), ctx.org.timezone),
      note: str(fd, "note") || null,
      notePrivate: bool(fd, "notePrivate"),
    });
    id = c.id;
  });
  if (res?.error) return res;
  refresh(slug);
  redirect(`/w/${slug}/care/${id}`);
}

export async function updateCaseAction(slug: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "care.edit");
    await care.updateCase(ctx, id, {
      status: (str(fd, "status") || undefined) as "open" | undefined,
      priority: (str(fd, "priority") || undefined) as "normal" | undefined,
      nextAction: str(fd, "nextAction") || null,
      nextActionAt: whenInput(str(fd, "nextActionAt"), ctx.org.timezone),
    });
    return "Case updated.";
  });
  refresh(slug, id);
  return res;
}

export async function assignCaseAction(slug: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "care.assign");
    await care.assignCase(ctx, id, str(fd, "userId"));
    return "Assigned.";
  });
  refresh(slug, id);
  return res;
}

export async function escalateCaseAction(slug: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "care.assign");
    await care.escalateCase(ctx, id, str(fd, "userId"), str(fd, "reason"));
    return "Escalated. They've been notified.";
  });
  refresh(slug, id);
  return res;
}

export async function resolveCaseAction(slug: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "care.edit");
    await care.resolveCase(ctx, id, str(fd, "summary"));
    return "Case resolved.";
  });
  refresh(slug, id);
  return res;
}

export async function reopenCaseAction(slug: string, id: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "care.edit");
    await care.reopenCase(ctx, id);
    return "Case reopened.";
  });
  refresh(slug, id);
  return res;
}

export async function addNoteAction(slug: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "care.edit");
    await care.addCareNote(ctx, id, str(fd, "body"), bool(fd, "isPrivate"));
    return "Note added.";
  });
  refresh(slug, id);
  return res;
}

/* ─────────────── Appointments ─────────────── */

function appointmentFromForm(fd: FormData, timeZone: string) {
  return {
    startsAt: whenInput(str(fd, "startsAt"), timeZone) ?? "",
    durationMinutes: str(fd, "durationMinutes") || 60,
    mode: (str(fd, "mode") || "in_person") as "in_person",
    location: str(fd, "location"),
    counsellorId: str(fd, "counsellorId"),
  };
}

export async function bookAppointmentAction(slug: string, caseId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "care.edit");
    await appointments.scheduleAppointment(ctx, caseId, appointmentFromForm(fd, ctx.org.timezone));
    return "Appointment booked.";
  });
  refresh(slug, caseId);
  return res;
}

export async function updateAppointmentAction(slug: string, caseId: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "care.edit");
    await appointments.updateAppointment(ctx, id, appointmentFromForm(fd, ctx.org.timezone));
    return "Appointment saved.";
  });
  refresh(slug, caseId);
  return res;
}

export async function appointmentStatusAction(slug: string, caseId: string, id: string, status: appointments.AppointmentStatus): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "care.edit");
    await appointments.setAppointmentStatus(ctx, id, status);
    return { done: "Marked as done.", missed: "Marked as missed.", cancelled: "Appointment cancelled.", scheduled: "Back on the schedule." }[status];
  });
  refresh(slug, caseId);
  return res;
}
