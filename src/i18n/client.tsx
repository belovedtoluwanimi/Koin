"use client";
import { createContext, useContext, useEffect, useMemo } from "react";
import type { Locale } from "./config";
import en from "./messages/en";
import { makeT, type T } from "./t";

const Ctx = createContext<T | null>(null);

/** Gives client components the translator, and sets the page's language for screen readers. */
export function I18nProvider({ locale, messages, children }: { locale: Locale; messages: Record<string, string>; children: React.ReactNode }) {
  const t = useMemo(() => makeT(locale, messages), [locale, messages]);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return <Ctx.Provider value={t}>{children}</Ctx.Provider>;
}

const EN = makeT("en", en);

/** For shared UI that also shows outside translated areas (marketing, sign-in): the translator above, else English. */
export function useTOrEnglish(): T {
  return useContext(Ctx) ?? EN;
}

export function useT(): T {
  const t = useContext(Ctx);
  if (!t) throw new Error("useT needs an I18nProvider above it");
  return t;
}
