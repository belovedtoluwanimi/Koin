"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { getT } from "@/i18n/server";
import { act, bool, str } from "@/server/action";
import { NotFoundError, UnauthorizedError, ValidationError } from "@/server/errors";
import { getMember, memberChurch, requestCode, signOutMember, verifyCode, verifyLink } from "@/server/member/auth";
import * as data from "@/server/member/data";

async function church(fd: FormData) {
  const c = await memberChurch(str(fd, "slug"));
  const t = await getT(c?.language);
  if (!c) throw new NotFoundError(t("member.err.unavailable"));
  return { c, t };
}
async function member(fd: FormData) {
  const m = await getMember(str(fd, "slug"));
  const t = await getT(m?.church.language);
  if (!m) throw new UnauthorizedError(t("member.err.signInAgain"));
  return { m, t };
}
const refresh = (slug: string) => revalidatePath(`/m/${slug}`, "layout");

export async function requestCodeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { c, t } = await church(fd);
    const who = str(fd, "identifier").trim();
    if (who.length < 5) throw new ValidationError(t("member.err.identifier"));
    const key = await requestCode(c, who);
    return { message: "", data: { key, who } };
  });
}

export async function verifyCodeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const slug = str(fd, "slug");
  const res = await act(async () => {
    const { c, t } = await church(fd);
    const ok = await verifyCode(c, str(fd, "key"), str(fd, "code"));
    if (!ok) throw new ValidationError(t("member.err.code"));
    return t("member.signedIn");
  });
  if (res?.ok) redirect(`/m/${slug}`);
  return res;
}

export async function verifyLinkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const slug = str(fd, "slug");
  const res = await act(async () => {
    const { c, t } = await church(fd);
    if (!(await verifyLink(c, str(fd, "t")))) throw new ValidationError(t("member.err.link"));
    return t("member.signedIn");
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
    const { m, t } = await member(fd);
    const r = await data.registerForEvent(m, str(fd, "eventId"), Number(str(fd, "guests") || "0"));
    refresh(m.church.slug);
    if (r.status === "waitlisted") return r.already ? t("member.events.alreadyWaitlist") : t("member.events.waitlisted");
    return r.already ? t("member.events.alreadyRegistered") : t("member.events.done");
  });
}

export async function cancelEventAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { m, t } = await member(fd);
    await data.cancelEvent(m, str(fd, "eventId"));
    refresh(m.church.slug);
    return t("member.events.cancelled");
  });
}

export async function prayerAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { m, t } = await member(fd);
    await data.submitPrayer(m, { body: str(fd, "body"), privacy: str(fd, "privacy"), urgent: bool(fd, "urgent") });
    refresh(m.church.slug);
    return t("member.prayer.thanks");
  });
}

export async function profileChangeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { m, t } = await member(fd);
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
    return t.n("member.me.sent", n);
  });
}
