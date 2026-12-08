"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { act, bool, str } from "@/server/action";
import { NotFoundError, UnauthorizedError, ValidationError } from "@/server/errors";
import { getMember, memberChurch, requestCode, signOutMember, verifyCode, verifyLink } from "@/server/member/auth";
import * as data from "@/server/member/data";

async function church(fd: FormData) {
  const c = await memberChurch(str(fd, "slug"));
  if (!c) throw new NotFoundError("The member app isn't available for this church.");
  return c;
}
async function member(fd: FormData) {
  const m = await getMember(str(fd, "slug"));
  if (!m) throw new UnauthorizedError("Please sign in again.");
  return m;
}
const refresh = (slug: string) => revalidatePath(`/m/${slug}`, "layout");

export async function requestCodeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const c = await church(fd);
    const who = str(fd, "identifier").trim();
    if (who.length < 5) throw new ValidationError("Enter the email or phone number the church has for you.");
    const key = await requestCode(c, who);
    return { message: "", data: { key, who } };
  });
}

export async function verifyCodeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const slug = str(fd, "slug");
  const res = await act(async () => {
    const c = await church(fd);
    const ok = await verifyCode(c, str(fd, "key"), str(fd, "code"));
    if (!ok) throw new ValidationError("That code isn't right or has expired. Check it, or ask for a new one.");
    return "Signed in.";
  });
  if (res?.ok) redirect(`/m/${slug}`);
  return res;
}

export async function verifyLinkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const slug = str(fd, "slug");
  const res = await act(async () => {
    const c = await church(fd);
    if (!(await verifyLink(c, str(fd, "t")))) throw new ValidationError("This sign-in link has expired or was already used. Ask for a new code.");
    return "Signed in.";
  });
  if (res?.ok) redirect(`/m/${slug}`);
  return res;
}

export async function signOutAction(fd: FormData) {
  const slug = str(fd, "slug");
  await signOutMember(slug);
  redirect(`/m/${slug}/login`);
}

export async function registerEventAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const m = await member(fd);
    const r = await data.registerForEvent(m, str(fd, "eventId"), Number(str(fd, "guests") || "0"));
    refresh(m.church.slug);
    if (r.status === "waitlisted") return r.already ? "You're already on the waiting list." : "The event is full, so you're on the waiting list. We'll message you if a place opens up.";
    return r.already ? "You're already registered." : "You're registered. See you there!";
  });
}

export async function cancelEventAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const m = await member(fd);
    await data.cancelEvent(m, str(fd, "eventId"));
    refresh(m.church.slug);
    return "Your registration is cancelled.";
  });
}

export async function prayerAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const m = await member(fd);
    await data.submitPrayer(m, { body: str(fd, "body"), privacy: str(fd, "privacy"), urgent: bool(fd, "urgent") });
    refresh(m.church.slug);
    return "Thank you. Your request has been shared, and the church will be praying.";
  });
}

export async function profileChangeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const m = await member(fd);
    const n = await data.requestProfileChange(m, {
      preferredName: str(fd, "preferredName"),
      phone: str(fd, "phone"),
      email: str(fd, "email"),
      address: str(fd, "address"),
      city: str(fd, "city"),
      householdAddress: str(fd, "householdAddress"),
      note: str(fd, "note"),
    });
    refresh(m.church.slug);
    return `Thanks! ${n === 1 ? "Your change has" : `Your ${n} changes have`} been sent to the church office to check.`;
  });
}
