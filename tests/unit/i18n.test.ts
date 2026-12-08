import { describe, expect, it } from "vitest";
import { dateLocale, fromAcceptLanguage, LOCALES } from "@/i18n/config";
import en from "@/i18n/messages/en";
import fr from "@/i18n/messages/fr";
import ha from "@/i18n/messages/ha";
import ig from "@/i18n/messages/ig";
import yo from "@/i18n/messages/yo";
import { makeT, messagesFor, type Messages } from "@/i18n/translate";

const CATALOGS: Record<string, Messages> = { yo, ig, ha, fr };

/** Placeholders ({name}) and styling tags (<em>…</em>) a translation has to keep. */
const tokens = (s: string) => [...s.matchAll(/\{\w+\}|<\/?\w+>/g)].map((m) => m[0]).sort();

describe("translations", () => {
  for (const [locale, messages] of Object.entries(CATALOGS)) {
    it(`${locale}: only uses keys that exist in English`, () => {
      for (const key of Object.keys(messages)) expect(key in en, `${locale} ${key}`).toBe(true);
    });

    it(`${locale}: keeps every placeholder and tag of the English`, () => {
      for (const [key, text] of Object.entries(messages)) expect(tokens(text!), `${locale} ${key}`).toEqual(tokens(en[key as keyof typeof en]));
    });

    it(`${locale}: translates every message`, () => {
      expect(Object.keys(en).filter((k) => !(k in messages))).toEqual([]);
    });
  }

  it("picks the best language from the browser's Accept-Language", () => {
    expect(fromAcceptLanguage("yo-NG,en;q=0.5")).toBe("yo");
    expect(fromAcceptLanguage("de-DE,fr;q=0.8,en;q=0.5")).toBe("fr");
    expect(fromAcceptLanguage("de-DE")).toBeNull();
    expect(fromAcceptLanguage(null)).toBeNull();
  });

  it("fills placeholders and picks plural forms", () => {
    const t = makeT("en", messagesFor("en"));
    expect(t("public.reg.registered", { name: "Ada" })).toBe("You're registered, Ada!");
    expect(t.n("public.event.placesLeft", 1)).toBe("Only 1 place left");
    expect(t.n("public.event.placesLeft", 3)).toBe("Only 3 places left");
    const fr = makeT("fr", messagesFor("fr"));
    expect(fr.n("public.ticket.places", 0)).toBe(fr.n("public.ticket.places", 1).replace("1", "0"));
  });

  it("falls back to English for anything a language hasn't translated", () => {
    const t = makeT("yo", { ...messagesFor("en"), "lang.label": "Èdè" });
    expect(t("lang.label")).toBe("Èdè");
    expect(t("form.firstName")).toBe("First name");
  });

  it("keeps the English date style and has a date locale for each language", () => {
    expect(dateLocale("en")).toBe("en-GB");
    for (const l of LOCALES) expect(() => new Intl.DateTimeFormat(dateLocale(l))).not.toThrow();
  });
});
