"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { act, bool, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import * as att from "@/server/services/attendance";
import * as checkin from "@/server/services/checkin";

const refresh = (slug: string, id?: string) => {
  revalidatePath(`/w/${slug}/attendance`);
  if (id) revalidatePath(`/w/${slug}/attendance/${id}`);
  revalidatePath(`/w/${slug}`, "layout");
};

export async function saveServiceAction(slug: string, id: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "attendance.record");
    await att.saveService(ctx, id, {
      name: str(fd, "name"),
      weekday: str(fd, "weekday") || "0",
      time: str(fd, "time"),
      isActive: id ? bool(fd, "isActive") : true,
    });
    return id ? "Service updated." : "Service added.";
  });
  refresh(slug);
  return res;
}

export async function openOccurrenceAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  let id = "";
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "attendance.record");
    id = await att.openOccurrence(ctx, str(fd, "serviceId"), str(fd, "date"));
  });
  if (res?.error) return res;
  refresh(slug);
  redirect(`/w/${slug}/attendance/${id}`);
}

/** Tap-to-mark. Deliberately doesn't re-render the roll-call page (the client keeps its own state). */
export async function setPresenceAction(slug: string, occurrenceId: string, personId: string, present: boolean): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "attendance.record");
    const n = await att.setPresence(ctx, occurrenceId, personId, present);
    return { data: { present: n } };
  });
  revalidatePath(`/w/${slug}/attendance`);
  return res;
}

export async function markGroupAction(slug: string, occurrenceId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "attendance.record");
    const r = await att.markGroupPresent(ctx, occurrenceId, str(fd, "groupId"));
    return r.added === 0
      ? `Everyone in ${r.group} was already marked present.`
      : `Marked ${r.added} ${r.added === 1 ? "person" : "people"} from ${r.group} present.`;
  });
  refresh(slug, occurrenceId);
  return res;
}

export async function headcountAction(slug: string, occurrenceId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "attendance.record");
    const total = await att.saveHeadcount(ctx, occurrenceId, {
      men: str(fd, "men") || "0",
      women: str(fd, "women") || "0",
      children: str(fd, "children") || "0",
      firstTimers: str(fd, "firstTimers") || "0",
      notes: str(fd, "notes"),
    });
    return `Headcount saved — ${total.toLocaleString()} in total.`;
  });
  refresh(slug, occurrenceId);
  return res;
}

/** Self check-in by QR code: open it for the day, or close it early. */
export async function setCheckinAction(slug: string, occurrenceId: string, open: boolean): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "attendance.record");
    if (open) {
      await checkin.openCheckin(ctx, occurrenceId);
      return "Self check-in is open until the end of the day.";
    }
    await checkin.closeCheckin(ctx, occurrenceId);
    return "Self check-in closed. The QR code no longer works.";
  });
  refresh(slug, occurrenceId);
  return res;
}
