"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { act, list, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import { multiplyGroup } from "@/server/services/multiplication";

/** Starts the new group from an existing one, then opens it. */
export async function multiplyGroupAction(slug: string, groupId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  let created = "";
  const res = await act(async () => {
    const ctx = await requireOrg(slug);
    created = await multiplyGroup(ctx, groupId, {
      name: str(fd, "name"),
      leaderId: str(fd, "leaderId"),
      meetingDay: str(fd, "meetingDay"),
      meetingTime: str(fd, "meetingTime"),
      location: str(fd, "location"),
      personIds: list(fd, "personId"),
    });
  });
  if (res?.error) return res;
  revalidatePath(`/w/${slug}/groups`, "layout");
  redirect(`/w/${slug}/groups/${created}?started=1`);
}
