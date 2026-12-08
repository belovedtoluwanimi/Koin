"use server";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { THEMES, THEME_COOKIE, type Theme } from "@/lib/theme";
import { getSessionUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";

/** Saves the appearance preference to the account (so it follows the user across devices) and the cookie. */
export async function saveThemeAction(theme: Theme) {
  if (!THEMES.includes(theme)) return;
  (await cookies()).set(THEME_COOKIE, theme, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  const user = await getSessionUser();
  // Demo personas are shared by everyone trying the demo: their choice stays in this browser only.
  if (user && !user.isDemo) await db().update(users).set({ theme }).where(eq(users.id, user.id));
}
