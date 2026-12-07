"use server";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/ui/form";
import { act, list, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import * as absence from "@/server/services/absence";

const refresh = (slug: string, personId?: string) => {
  revalidatePath(`/w/${slug}`, "layout");
  if (personId) revalidatePath(`/w/${slug}/people/${personId}`);
};

export async function sendAbsenceMessageAction(slug: string, reviewId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slug, "messages.send");
    const channel = str(fd, "channel") === "email" ? "email" : "whatsapp";
    const r = await absence.sendAbsenceMessage(ctx, reviewId, { body: str(fd, "body"), channel });
    refresh(slug, r.personId);
    return "Message sent. Thank you for reaching out.";
  });
}

export async function updateAbsenceReviewAction(slug: string, reviewId: string, status: "reached_out" | "resolved" | "dismissed", _: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slug);
    const r = await absence.updateAbsenceReview(ctx, reviewId, { status, outcome: str(fd, "outcome") });
    refresh(slug, r.personId);
    return { reached_out: "Saved as reached out.", resolved: "Resolved.", dismissed: "Dismissed." }[status];
  });
}

export async function assignAbsenceReviewsAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slug, "people.edit");
    const n = await absence.assignAbsenceReviews(ctx, list(fd, "ids"), str(fd, "userId"));
    refresh(slug);
    return n === 1 ? "1 person assigned." : `${n} people assigned.`;
  });
}

export async function scanAbsencesAction(slug: string): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slug, "people.edit");
    const r = await absence.scanAbsencesNow(ctx);
    refresh(slug);
    const parts = [r.opened ? `${r.opened} new` : "No one new", r.returned ? `${r.returned} came back` : null].filter(Boolean);
    return `Checked. ${parts.join(", ")}.`;
  });
}
