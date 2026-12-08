"use server";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { getSessionUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { isLocale, LANG_COOKIE } from "./config";

/** Remembers someone's language in this browser and, if they're signed in to KOIN, on their account. */
export async function setLanguageAction(locale: string) {
  if (!isLocale(locale)) return;
  (await cookies()).set(LANG_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true });
  const user = await getSessionUser().catch(() => null);
  if (user && !user.isDemo) await db().update(users).set({ language: locale }).where(eq(users.id, user.id));
}
