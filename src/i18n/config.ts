/** The interface languages. English is complete; the others fall back to English for anything not yet translated. */
export const LOCALES = ["en", "yo", "ig", "ha", "fr"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

/** Each language in its own name, for the language picker. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  yo: "Yorùbá",
  ig: "Igbo",
  ha: "Hausa",
  fr: "Français",
};

/** For dates and numbers. Yoruba, Igbo and Hausa use Nigerian formats. */
export const INTL_LOCALE: Record<Locale, string> = { en: "en-NG", yo: "yo-NG", ig: "ig-NG", ha: "ha-NG", fr: "fr-FR" };

export const LANG_COOKIE = "koin_lang";

export const isLocale = (v: unknown): v is Locale => typeof v === "string" && (LOCALES as readonly string[]).includes(v);

/** The best supported language from an Accept-Language header, if any. */
export function fromAcceptLanguage(header: string | null | undefined): Locale | null {
  if (!header) return null;
  const wanted = header
    .split(",")
    .map((part) => {
      const [tag, q] = part.trim().split(";q=");
      return { lang: tag!.toLowerCase().split("-")[0]!, q: q ? Number(q) : 1 };
    })
    .filter((x) => x.lang && Number.isFinite(x.q))
    .sort((a, b) => b.q - a.q);
  return wanted.map((w) => w.lang).find(isLocale) ?? null;
}

type Vars = Record<string, string | number>;

/** Fills {name} placeholders. */
export function format(template: string, vars?: Vars) {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/**
 * The locale to hand Intl for dates. English keeps the en-GB style used across KOIN; the others use
 * their own month and day names when the runtime has them (and fall back to en-GB when it doesn't).
 */
export function dateLocale(locale: Locale): string {
  if (locale === "en") return "en-GB";
  try {
    return Intl.DateTimeFormat.supportedLocalesOf([INTL_LOCALE[locale]]).length ? INTL_LOCALE[locale] : "en-GB";
  } catch {
    return "en-GB";
  }
}
