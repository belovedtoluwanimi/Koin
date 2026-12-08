"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { act, bool, list, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import { checkInTicket, ticketsReady, type CheckInResult } from "@/server/services/event-tickets";
import * as ev from "@/server/services/events";

const refresh = (slug: string, id?: string) => {
  revalidatePath(`/w/${slug}/events`);
  revalidatePath(`/w/${slug}`, "layout");
  if (id) revalidatePath(`/w/${slug}/events/${id}`);
};

export async function saveEventAction(slug: string, id: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  let saved = "";
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "events.manage");
    saved = await ev.saveEvent(ctx, id, {
      title: str(fd, "title"),
      description: str(fd, "description"),
      startsAt: str(fd, "startsAt"),
      endsAt: str(fd, "endsAt") || null,
      location: str(fd, "location"),
      capacity: str(fd, "capacity"),
      isPublic: bool(fd, "isPublic"),
      registrationOpen: bool(fd, "registrationOpen"),
      price: str(fd, "price"),
      waitlist: bool(fd, "waitlist"),
    }, (tx) => ticketsReady(tx, ctx.orgId));
    return "Event saved.";
  });
  if (res?.error) return res;
  refresh(slug, saved);
  if (!id) redirect(`/w/${slug}/events/${saved}`);
  return res;
}

export async function deleteEventAction(slug: string, id: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "events.manage");
    await ev.archiveEvent(ctx, id);
  });
  if (res?.error) return res;
  refresh(slug);
  redirect(`/w/${slug}/events`);
}

export async function addRegistrationsAction(slug: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "events.manage");
    const n = await ev.addRegistrations(ctx, id, list(fd, "personId"), Number(str(fd, "guests") || 0));
    return n === 0 ? "They were already registered." : `Registered ${n} ${n === 1 ? "person" : "people"}.`;
  });
  refresh(slug, id);
  return res;
}

export async function registrationStatusAction(slug: string, eventId: string, registrationId: string, status: "registered" | "attended" | "cancelled"): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "events.manage");
    await ev.setRegistrationStatus(ctx, registrationId, status);
    return status === "attended" ? "Checked in." : status === "cancelled" ? "Registration cancelled." : "Registration restored.";
  });
  refresh(slug, eventId);
  return res;
}

/** The door check-in: a scanned or typed ticket code. Returns what to show the person at the door. */
export async function checkInTicketAction(slug: string, eventId: string, code: string): Promise<CheckInResult> {
  let result: CheckInResult = { ok: false, message: "Something went wrong. Try again." };
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "events.manage");
    result = await checkInTicket(ctx, eventId, code);
  });
  if (res?.error) return { ok: false, message: res.error };
  if (result.ok) refresh(slug, eventId);
  return result;
}
