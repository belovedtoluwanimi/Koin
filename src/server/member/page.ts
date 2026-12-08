import "server-only";
import { redirect } from "next/navigation";
import { getMember } from "./auth";

/** The signed-in member for a member-app page (the layout has already checked). */
export async function requireMember(slug: string) {
  const m = await getMember(slug);
  if (!m) redirect(`/m/${slug}/login`);
  return m;
}
