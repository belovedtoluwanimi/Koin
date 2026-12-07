"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { act, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import { zonedInputToDate } from "@/lib/utils";
import * as disc from "@/server/services/discipleship";
import * as classes from "@/server/services/discipleship-classes";

const refresh = (slug: string, id?: string) => {
  revalidatePath(`/w/${slug}/discipleship`);
  revalidatePath(`/w/${slug}`, "layout");
  if (id) revalidatePath(`/w/${slug}/discipleship/${id}`);
};

export async function savePathwayAction(slug: string, id: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  let saved = "";
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "discipleship.manage");
    const titles = fd.getAll("stepTitle").map(String);
    const ids = fd.getAll("stepId").map(String);
    const urls = fd.getAll("stepUrl").map(String);
    const descs = fd.getAll("stepDescription").map(String);
    saved = await disc.savePathway(ctx, id, {
      name: str(fd, "name"),
      description: str(fd, "description") || null,
      steps: titles
        .map((title, i) => ({ id: ids[i] || undefined, title, resourceUrl: urls[i] || null, description: descs[i] || null }))
        .filter((s) => s.title.trim()),
    });
  });
  if (res?.error) return res;
  refresh(slug, saved);
  redirect(`/w/${slug}/discipleship/${saved}`);
}

export async function enrolAction(slug: string, pathwayId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "discipleship.create");
    const ids = fd.getAll("personId").map(String).filter(Boolean);
    if (!ids.length) return { message: "Choose someone to enrol." };
    let n = 0;
    const errors: string[] = [];
    for (const pid of ids) {
      try {
        await disc.enrolParticipant(ctx, pathwayId, pid, str(fd, "mentorId") || null);
        n++;
      } catch (e) {
        errors.push(e instanceof Error ? e.message : "Could not enrol");
      }
    }
    return errors.length ? { message: `Enrolled ${n}. ${errors.join(" ")}` } : `Enrolled ${n} ${n === 1 ? "person" : "people"}.`;
  });
  refresh(slug, pathwayId);
  return res;
}

export async function toggleStepAction(slug: string, pathwayId: string, participantId: string, stepId: string, done: boolean): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "discipleship.create");
    const r = await disc.toggleStep(ctx, participantId, stepId, done);
    return r.finished ? "Pathway completed — celebrate with them!" : undefined;
  });
  refresh(slug, pathwayId);
  return res;
}

export async function updateParticipantAction(slug: string, pathwayId: string, participantId: string, status: "active" | "paused" | "withdrawn"): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "discipleship.create");
    await disc.updateParticipant(ctx, participantId, { status });
  });
  refresh(slug, pathwayId);
  return res;
}

const classFields = (fd: FormData, tz: string) => ({
  title: str(fd, "title"),
  startsAt: zonedInputToDate(str(fd, "startsAt"), tz) ?? new Date(Number.NaN),
  location: str(fd, "location"),
  leaderId: str(fd, "leaderId"),
  stepId: str(fd, "stepId"),
});

export async function scheduleClassAction(slug: string, pathwayId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "discipleship.manage");
    await classes.scheduleClass(ctx, pathwayId, classFields(fd, ctx.org.timezone));
    return "Class scheduled. Leaders and mentors get a reminder the day before.";
  });
  refresh(slug, pathwayId);
  return res;
}

export async function updateClassAction(slug: string, pathwayId: string, sessionId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "discipleship.manage");
    await classes.updateClass(ctx, sessionId, classFields(fd, ctx.org.timezone));
    return "Class updated.";
  });
  refresh(slug, pathwayId);
  revalidatePath(`/w/${slug}/discipleship/${pathwayId}/classes/${sessionId}`);
  return res;
}

export async function deleteClassAction(slug: string, pathwayId: string, sessionId: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "discipleship.manage");
    await classes.deleteClass(ctx, sessionId);
  });
  if (res?.error) return res;
  refresh(slug, pathwayId);
  redirect(`/w/${slug}/discipleship/${pathwayId}`);
}

/** Tap-to-mark at a class. Doesn't re-render the page (the list keeps its own state). */
export async function setClassPresenceAction(slug: string, sessionId: string, personId: string, present: boolean): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slug, "discipleship.create");
    const n = await classes.setClassPresence(ctx, sessionId, personId, present);
    return { data: { present: n } };
  });
}

export async function completeStepForPresentAction(slug: string, pathwayId: string, sessionId: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "discipleship.create");
    const r = await classes.completeStepForPresent(ctx, sessionId);
    return r.done ? `Recorded “${r.step}” for ${r.done} ${r.done === 1 ? "person" : "people"}.` : `Everyone present already has “${r.step}”.`;
  });
  refresh(slug, pathwayId);
  revalidatePath(`/w/${slug}/discipleship/${pathwayId}/classes/${sessionId}`);
  return res;
}
