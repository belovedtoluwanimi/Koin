"use server";
import { redirect } from "next/navigation";
import { unsubscribeEmail } from "@/server/services/consent";

/** A button press, not the link itself, unsubscribes: mail scanners open links but don't submit forms. */
export async function unsubscribeAction(token: string, resubscribe: boolean) {
  const ok = await unsubscribeEmail(token, resubscribe);
  redirect(`/unsubscribe/${encodeURIComponent(token)}?${ok ? (resubscribe ? "back=1" : "done=1") : "invalid=1"}`);
}
