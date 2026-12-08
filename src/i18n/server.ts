import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { getSessionUser } from "@/server/auth/session";
import { DEFAULT_LOCALE, fromAcceptLanguage, isLocale, LANG_COOKIE, type Locale } from "./config";
import { makeT, messagesFor } from "./translate";

/**
 * Which language to show: the person's own choice (this browser, then their account), then the
 * church's language (on its public pages and member app), then the browser's languages, then English.
 */
export const getLocale = cache(async (churchLanguage?: string | null): Promise<Locale> => {
  const chosen = (await cookies()).get(LANG_COOKIE)?.value;
  if (isLocale(chosen)) return chosen;
  const user = await getSessionUser().catch(() => null);
  if (user && isLocale(user.language)) return user.language;
  if (isLocale(churchLanguage)) return churchLanguage;
  return fromAcceptLanguage((await headers()).get("accept-language")) ?? DEFAULT_LOCALE;
});

/** The translator for this request. */
export async function getT(churchLanguage?: string | null) {
  const locale = await getLocale(churchLanguage);
  return makeT(locale, messagesFor(locale));
}
