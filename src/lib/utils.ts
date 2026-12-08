import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")).toUpperCase() || "?";
}

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const shortFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit" });

export function toDate(d: Date | string | null | undefined): Date | null {
  if (!d) return null;
  const date = typeof d === "string" ? new Date(d.length === 10 ? `${d}T12:00:00` : d) : d;
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(d: Date | string | null | undefined, opts: { short?: boolean; locale?: string } = {}) {
  const date = toDate(d);
  if (!date) return "—";
  const short = opts.short && date.getFullYear() === new Date().getFullYear();
  if (opts.locale && opts.locale !== "en-GB") return new Intl.DateTimeFormat(opts.locale, { day: "numeric", month: "short", ...(short ? {} : { year: "numeric" }) }).format(date);
  return (short ? shortFmt : dateFmt).format(date);
}

/**
 * Date and time of an instant. Pass the church's time zone so a 6:30 PM class
 * reads 6:30 PM for the team, whatever zone the server happens to run in.
 */
export function formatDateTime(d: Date | string | null | undefined, timeZone?: string, locale = "en-GB") {
  const date = toDate(d);
  if (!date) return "—";
  if (!timeZone) return `${formatDate(date, { short: true, locale })}, ${locale === "en-GB" ? timeFmt.format(date) : new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(date)}`;
  const sameYear = zonedParts(date, timeZone).year === zonedParts(new Date(), timeZone).year;
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }), timeZone }).format(date);
  return `${day}, ${new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone }).format(date)}`;
}

function zonedParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute"), second: get("second") };
}

/** Milliseconds `timeZone` is ahead of UTC at `date`. */
function zoneOffset(date: Date, timeZone: string) {
  const p = zonedParts(date, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * Reads a `datetime-local` value ("2026-12-10T18:30") as wall-clock time in
 * the church's time zone. Returns null when it isn't a valid date-time.
 */
export function zonedInputToDate(value: string, timeZone: string): Date | null {
  const v = value.trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(v);
  if (!m) {
    // An absolute timestamp (ISO with an offset) — or junk.
    const d = v ? new Date(v) : null;
    return d && !Number.isNaN(d.getTime()) ? d : null;
  }
  const [y, mo, d, h, mi, se] = m.slice(1).map((x) => Number(x ?? 0)) as [number, number, number, number, number, number];
  const wall = Date.UTC(y, mo - 1, d, h, mi, se);
  let utc = wall - zoneOffset(new Date(wall), timeZone);
  // A second pass settles instants near a daylight-saving change.
  utc = wall - zoneOffset(new Date(utc), timeZone);
  const out = new Date(utc);
  return Number.isNaN(out.getTime()) ? null : out;
}

/** `datetime-local` value for an instant, as wall-clock time in `timeZone`. */
export function dateToZonedInput(d: Date | string | null | undefined, timeZone: string) {
  const date = toDate(d);
  if (!date) return "";
  const p = zonedParts(date, timeZone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** "in 2 days", "3 hours ago", "today" */
export function relative(d: Date | string | null | undefined) {
  const date = toDate(d);
  if (!date) return "—";
  const diff = date.getTime() - Date.now();
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (abs < 60_000) return "just now";
  if (abs < 3600_000) return rtf.format(Math.round(diff / 60_000), "minute");
  if (abs < 86400_000) return rtf.format(Math.round(diff / 3600_000), "hour");
  if (abs < 7 * 86400_000) return rtf.format(Math.round(diff / 86400_000), "day");
  if (abs < 60 * 86400_000) return rtf.format(Math.round(diff / (7 * 86400_000)), "week");
  return formatDate(date, { short: true });
}

export function plural(n: number, one: string, many = `${one}s`) {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

export function greeting(timezone: string) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: timezone }).format(new Date()));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/** A Date `days` from now (negative for the past). Request-time helper for server components. */
export function daysFromNow(days: number) {
  return new Date(Date.now() + days * 86400_000);
}

/** `datetime-local` input value `hours` from now, in the church's time zone. */
export function localInputValue(hours: number, timeZone: string) {
  return dateToZonedInput(new Date(Date.now() + hours * 3600_000), timeZone);
}
