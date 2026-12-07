"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { act, bool, list, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import { ValidationError } from "@/server/errors";
import * as reports from "@/server/services/group-reports";
import * as groups from "@/server/services/groups";

const refresh = (slug: string, id?: string) => {
  revalidatePath(`/w/${slug}/groups`);
  revalidatePath(`/w/${slug}`, "layout");
  if (id) revalidatePath(`/w/${slug}/groups/${id}`);
};

export async function saveGroupAction(slug: string, id: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  let saved = "";
  const res = await act(async () => {
    const ctx = await requireOrg(slug);
    saved = await groups.saveGroup(ctx, id, {
      name: str(fd, "name"),
      description: str(fd, "description") || null,
      category: str(fd, "category") || null,
      kind: (str(fd, "kind") || "small_group") as groups.GroupKind,
      leaderId: str(fd, "leaderId") || null,
      assistantLeaderId: str(fd, "assistantLeaderId") || null,
      meetingDay: str(fd, "meetingDay") || null,
      meetingTime: str(fd, "meetingTime") || null,
      location: str(fd, "location") || null,
      isActive: id ? bool(fd, "isActive") : true,
    });
    return "Group saved.";
  });
  if (res?.error) return res;
  refresh(slug, saved);
  if (!id) redirect(`/w/${slug}/groups/${saved}`);
  return res;
}

export async function addMembersAction(slug: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug);
    const n = await groups.addGroupMembers(ctx, id, list(fd, "personId"));
    return `Added ${n} ${n === 1 ? "person" : "people"}.`;
  });
  refresh(slug, id);
  return res;
}

export async function removeMemberAction(slug: string, id: string, personId: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug);
    await groups.removeGroupMember(ctx, id, personId);
  });
  refresh(slug, id);
  return res;
}

export async function attendanceAction(slug: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug);
    const n = await groups.recordGroupAttendance(ctx, id, str(fd, "date"), list(fd, "present"));
    return `Attendance saved — ${n} present.`;
  });
  refresh(slug, id);
  return res;
}

/** Placement page and profile: put people in a Sunday school class or house fellowship (or take them out). */
export async function placeAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug);
    const kind = str(fd, "kind");
    if (kind !== "sunday_school" && kind !== "house_fellowship") throw new ValidationError("Choose Sunday school or house fellowship.");
    const groupId = str(fd, "groupId") || null;
    const n = await groups.placeMany(ctx, list(fd, "personId"), kind, groupId);
    const what = kind === "sunday_school" ? "Sunday school class" : "house fellowship";
    return groupId ? `Placed ${n} ${n === 1 ? "person" : "people"}.` : `Taken out of their ${what}.`;
  });
  revalidatePath(`/w/${slug}/groups`, "layout");
  revalidatePath(`/w/${slug}/people`, "layout");
  revalidatePath(`/w/${slug}`, "layout");
  return res;
}

export async function submitReportAction(slug: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slug);
    const names = fd.getAll("visitorName").map(String);
    const phones = fd.getAll("visitorPhone").map(String);
    const r = await reports.submitGroupReport(ctx, id, {
      meetingDate: str(fd, "meetingDate"),
      met: str(fd, "met") !== "no",
      presentIds: list(fd, "present"),
      visitors: names.map((name, i) => ({ name: name.trim(), phone: phones[i]?.trim() || null })).filter((v) => v.name),
      testimonies: str(fd, "testimonies"),
      prayerPoints: str(fd, "prayerPoints"),
      offering: str(fd, "offering"),
      notes: str(fd, "notes"),
      needsAttention: str(fd, "needsAttention"),
    });
    refresh(slug, id);
    revalidatePath(`/w/${slug}/groups/reports`);
    return r.newVisitors
      ? `Report sent. ${r.newVisitors === 1 ? "The visitor is" : `${r.newVisitors} visitors are`} now in follow-up. Thank you!`
      : "Report sent. Thank you!";
  });
}

export async function nudgeLeaderAction(slug: string, id: string): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slug);
    const name = await reports.nudgeLeader(ctx, id);
    return `Reminder sent to the leader of ${name}.`;
  });
}

export async function confirmOfferingAction(slug: string, reportId: string): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slug, "giving.manage");
    await reports.confirmOffering(ctx, reportId);
    revalidatePath(`/w/${slug}/groups/reports`);
    return "Offering confirmed.";
  });
}
