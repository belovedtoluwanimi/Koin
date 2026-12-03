/**
 * Phone numbers for WhatsApp. People type numbers the way they say them
 * ("0803 123 4567", "+234 803…", "234803…", "00234…"); WhatsApp — both the
 * Cloud API and wa.me links — needs the full international number as digits
 * with no "+", no leading zero. The church's country decides the default
 * calling code for local numbers.
 */

const BY_COUNTRY: Record<string, string> = {
  nigeria: "234", ng: "234", nga: "234",
  ghana: "233", gh: "233",
  kenya: "254", ke: "254",
  "south africa": "27", za: "27",
  uganda: "256", ug: "256",
  tanzania: "255", tz: "255",
  rwanda: "250", rw: "250",
  cameroon: "237", cm: "237",
  zambia: "260", zm: "260",
  zimbabwe: "263", zw: "263",
  ethiopia: "251", et: "251",
  "sierra leone": "232", sl: "232",
  liberia: "231", lr: "231",
  benin: "229", bj: "229",
  togo: "228", tg: "228",
  senegal: "221", sn: "221",
  "côte d'ivoire": "225", "cote d'ivoire": "225", "ivory coast": "225", ci: "225",
  "united kingdom": "44", uk: "44", gb: "44", england: "44", scotland: "44", wales: "44",
  ireland: "353", ie: "353",
  "united states": "1", "united states of america": "1", usa: "1", us: "1", canada: "1", ca: "1",
  germany: "49", de: "49", netherlands: "31", nl: "31", france: "33", fr: "33", italy: "39", it: "39", spain: "34", es: "34",
  india: "91", in: "91", australia: "61", au: "61",
  "united arab emirates": "971", uae: "971", ae: "971",
};

const BY_TIMEZONE: Record<string, string> = {
  "Africa/Lagos": "234", "Africa/Accra": "233", "Africa/Nairobi": "254", "Africa/Johannesburg": "27",
  "Africa/Kampala": "256", "Africa/Dar_es_Salaam": "255", "Africa/Kigali": "250", "Africa/Douala": "237",
  "Africa/Lusaka": "260", "Africa/Harare": "263", "Africa/Addis_Ababa": "251", "Africa/Freetown": "232",
  "Africa/Monrovia": "231", "Europe/London": "44", "Europe/Dublin": "353", "America/New_York": "1",
  "America/Chicago": "1", "America/Los_Angeles": "1", "America/Toronto": "1",
};

/** The calling code for a church: its country if we know it, else its time zone, else Nigeria. */
export function callingCode(country?: string | null, timezone?: string | null): string {
  return BY_COUNTRY[(country ?? "").trim().toLowerCase()] ?? (timezone ? BY_TIMEZONE[timezone] : undefined) ?? "234";
}

/**
 * Returns the WhatsApp number (international digits, e.g. "2348031234567")
 * or null when the input can't be a real phone number.
 */
export function toWhatsAppNumber(raw: string | null | undefined, country?: string | null, timezone?: string | null): string | null {
  const s = (raw ?? "").trim();
  let d = s.replace(/\D/g, "");
  if (d.length < 7) return null;
  const ok = (n: string) => (n.length >= 8 && n.length <= 15 && !n.startsWith("0") ? n : null);
  if (s.startsWith("+")) return ok(d);
  if (d.startsWith("00")) return ok(d.slice(2));
  const cc = callingCode(country, timezone);
  // Already international, just without the "+" (e.g. 2348031234567).
  if (d.startsWith(cc) && d.length >= cc.length + 8) return ok(d);
  if (d.startsWith("0")) d = d.replace(/^0+/, "");
  return ok(cc + d);
}

/** A click-to-chat link that opens WhatsApp (app or web) with the message typed in. */
export function whatsAppLink(number: string, text?: string): string {
  return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/** Fills {{first_name}}, {{last_name}} and {{church_name}} (shared by the server and the composer preview). */
export function renderTemplate(body: string, vars: Record<string, string>) {
  return body.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, k: string) => vars[k] ?? "");
}
