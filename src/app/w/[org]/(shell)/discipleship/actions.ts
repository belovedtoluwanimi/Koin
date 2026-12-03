"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { act, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import { zonedInputToDate } from "@/lib/utils";
import * as disc from "@/server/services/discipleship";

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

export async function scheduleSessionAction(slug: string, pathwayId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "discipleship.manage");
    await disc.scheduleSession(ctx, pathwayId, {
      title: str(fd, "title"),
      startsAt: zonedInputToDate(str(fd, "startsAt"), ctx.org.timezone) ?? new Date(Number.NaN),
      location: str(fd, "location") || null,
      leaderId: str(fd, "leaderId") || null,
    });
    return "Class scheduled.";
  });
  refresh(slug, pathwayId);
  return res;
}
