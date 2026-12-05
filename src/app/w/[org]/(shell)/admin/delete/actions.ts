"use server";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { act, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import { cancelDeletion, requestDeletion } from "@/server/services/church-deletion";

/** The owner confirms (church name + password); the church closes now and is erased after 30 days. */
export async function requestDeletionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const slug = str(fd, "slug");
  const res = await act(async () => {
    const ctx = await requireOrg(slug);
    await requestDeletion(ctx, {
      confirmName: str(fd, "confirmName"),
      password: str(fd, "password"),
      reason: str(fd, "reason"),
      feedback: str(fd, "feedback"),
      understood: str(fd, "understood") || undefined,
    });
  });
  if (res?.error) return res;
  redirect(`/w/${slug}/deleting`);
}

/** The owner changes their mind: everything comes back as it was. */
export async function cancelDeletionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const slug = str(fd, "slug");
  const res = await act(async () => {
    const ctx = await requireOrg(slug, undefined, { allowWhileDeleting: true });
    await cancelDeletion(ctx);
  });
  if (res?.error) return res;
  redirect(`/w/${slug}?restored=1`);
}
