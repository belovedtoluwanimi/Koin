import type { Locale } from "./config";
import en, { type MessageKey } from "./messages/en";
import fr from "./messages/fr";
import ha from "./messages/ha";
import ig from "./messages/ig";
import yo from "./messages/yo";

export type { MessageKey };
export type Messages = Partial<Record<MessageKey, string>>;
const ALL: Record<Locale, Messages> = { en, yo, ig, ha, fr };

/** A language's messages, with English filling any gaps (sent to the browser for client components). */
export function messagesFor(locale: Locale): Record<MessageKey, string> {
  return { ...en, ...ALL[locale] };
}

export { makeT, type T } from "./t";
