import type { MessageKey } from "./messages/en";
import { format, type Locale } from "./config";

export type T = ((key: MessageKey, vars?: Record<string, string | number>) => string) & {
  /** "{count} place" / "{count} places": looks up key.one or key.other. */
  n: (key: string, count: number, vars?: Record<string, string | number>) => string;
  locale: Locale;
};

export function makeT(locale: Locale, messages: Record<string, string>): T {
  const t = ((key: MessageKey, vars?: Record<string, string | number>) => format(messages[key] ?? key, vars)) as T;
  const rules = new Intl.PluralRules(locale === "fr" ? "fr" : "en");
  t.n = (key, count, vars) => {
    const form = rules.select(count) === "one" ? "one" : "other";
    return format(messages[`${key}.${form}`] ?? messages[`${key}.other`] ?? key, { count, ...vars });
  };
  t.locale = locale;
  return t;
}
