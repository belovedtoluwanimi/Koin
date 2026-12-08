"use server";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { clientInfo, createSession, destroyCurrentSession, getSessionUser } from "@/server/auth/session";
import { ensureDemo, isPersona, personaUser } from "@/server/demo/demo";
import { AppError, publicMessage } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";

/** Signs this browser in to the demo church as one of its team. Not wrapped in act(): demo personas switch roles here. */
export async function startDemoAction(persona: string): Promise<ActionState> {
  let slug: string;
  try {
    if (!isPersona(persona)) return { error: "Choose someone to look around as." };
    const { ip } = await clientInfo();
    await rateLimit(`demo:${ip}`, 30, 3600);
    const church = await ensureDemo();
    if (!church) return { error: "The demo church is being set up. Please try again in a minute." };
    const userId = await personaUser(persona);
    if (!userId) return { error: "The demo church is being set up. Please try again in a minute." };
    if (await getSessionUser()) await destroyCurrentSession();
    await createSession(userId);
    slug = church.slug;
  } catch (e) {
    if (!(e instanceof AppError)) console.error("[koin:demo]", e);
    return { error: publicMessage(e) };
  }
  redirect(`/w/${slug}`);
}

/** Leaves the demo (signs out) and goes to sign-up or the home page. */
export async function leaveDemoAction(to: "signup" | "home") {
  const user = await getSessionUser();
  if (user?.isDemo) await destroyCurrentSession();
  redirect(to === "signup" ? "/signup" : "/");
}
