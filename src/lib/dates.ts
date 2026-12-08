/**
 * Calendar-date helpers for "church time". Dates are plain YYYY-MM-DD strings
 * (Postgres `date`), computed in the church's time zone so "today" and "this
 * Sunday" match what people in the building see on their phones.
 */

/** Today's date in a time zone, as YYYY-MM-DD. */
export function todayIn(timezone: string, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

const parse = (d: string) => new Date(`${d}T00:00:00Z`);
const fmt = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(date: string, days: number): string {
  const d = parse(date);
  d.setUTCDate(d.getUTCDate() + days);
  return fmt(d);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(date: string): number {
  return parse(date).getUTCDay();
}

/** The most recent date on or before `date` that falls on `weekday` (default Sunday). */
export function lastWeekday(date: string, weekday = 0): string {
  return addDays(date, -((weekdayOf(date) - weekday + 7) % 7));
}

/** First day of the month containing `date`. */
export function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** "MM-DD" keys for `days` consecutive days starting at `from` (Feb 29 birthdays celebrate on Feb 28 in other years). */
export function monthDayKeys(from: string, days: number): string[] {
  const keys: string[] = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(from, i);
    keys.push(d.slice(5));
    if (d.slice(5) === "02-28" && addDays(d, 1).slice(5) !== "02-29") keys.push("02-29");
  }
  return keys;
}

/** This year's (or next year's, if already past) occurrence of a recurring date, on or after `from`. */
export function nextOccurrence(original: string, from: string): string {
  const md = original.slice(5);
  const year = Number(from.slice(0, 4));
  const candidate = (y: number) => {
    const iso = `${y}-${md}`;
    // Feb 29 in a non-leap year → Feb 28.
    return md === "02-29" && fmt(parse(iso)).slice(5) !== "02-29" ? `${y}-02-28` : iso;
  };
  const thisYear = candidate(year);
  return thisYear >= from ? thisYear : candidate(year + 1);
}

/** Whole years between `original` and its occurrence on `on` (age or years married). */
export function yearsSince(original: string, on: string): number {
  return Number(on.slice(0, 4)) - Number(original.slice(0, 4));
}

/** Offset (ms) of a time zone from UTC at a given instant. */
function zoneOffset(at: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const v = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return Date.UTC(v("year"), v("month") - 1, v("day"), v("hour"), v("minute"), v("second")) - (at.getTime() - at.getMilliseconds());
}

/** Interprets a wall-clock "YYYY-MM-DDTHH:MM" (a datetime-local value) in the church's time zone. */
export function zonedToUtc(local: string, timezone: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local.trim());
  if (!m) return null;
  const guess = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!);
  if (Number.isNaN(guess)) return null;
  try {
    const first = guess - zoneOffset(new Date(guess), timezone);
    return new Date(guess - zoneOffset(new Date(first), timezone));
  } catch {
    return new Date(guess);
  }
}

/** A datetime-local input value ("YYYY-MM-DDTHH:MM") for an instant, in the church's time zone. */
export function toLocalInput(at: Date | null | undefined, timezone: string): string {
  if (!at) return "";
  try {
    return new Date(at.getTime() + zoneOffset(at, timezone)).toISOString().slice(0, 16);
  } catch {
    return at.toISOString().slice(0, 16);
  }
}

/** "Sun 6 Dec, 10:00"-style formatting in the church's time zone. */
export function formatInZone(
  at: Date | string,
  timezone: string,
  opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" },
  /** An Intl locale for the month and day names (see dateLocale in src/i18n/config.ts). */
  locale = "en-GB",
): string {
  const d = typeof at === "string" ? new Date(at) : at;
  try {
    return new Intl.DateTimeFormat(locale, { ...opts, timeZone: timezone }).format(d);
  } catch {
    return new Intl.DateTimeFormat(locale, opts).format(d);
  }
}

/**
 * Birthdays and anniversaries may be known without the year. Those are stored
 * with this placeholder year: a leap year (so 29 February works) and far
 * enough back that it is never mistaken for a real year (anything ≤ 1900 is
 * treated as "year unknown").
 */
export const UNKNOWN_YEAR = "0004";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const MONTH_NAMES = MONTHS;

/** True when the date has a real year (not the "year unknown" placeholder). */
export function hasRealYear(date: string | null | undefined): boolean {
  return !!date && Number(date.slice(0, 4)) > 1900;
}

/** Day, month and optional year → "YYYY-MM-DD"; "" when day or month is missing; "invalid" for a date that doesn't exist. */
export function composeDate(day: string, month: string, year: string): string {
  const d = Number(day);
  const m = Number(month);
  if (!day || !month) return day || month || year ? "invalid" : "";
  const y = year.trim() ? Number(year) : Number(UNKNOWN_YEAR);
  if (!Number.isInteger(d) || !Number.isInteger(m) || !Number.isInteger(y) || m < 1 || m > 12 || d < 1) return "invalid";
  if (year.trim() && (y < 1900 || y > new Date().getUTCFullYear())) return "invalid";
  const check = new Date(Date.UTC(2000, 0, 1));
  check.setUTCFullYear(y, m - 1, d);
  if (check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return "invalid";
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "YYYY-MM-DD" → { day, month, year } for the day/month/year picker; year is "" when unknown. */
export function splitDate(date: string | null | undefined): { day: string; month: string; year: string } {
  const m = date?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return { day: "", month: "", year: "" };
  return { day: String(Number(m[3])), month: String(Number(m[2])), year: hasRealYear(date) ? m[1]! : "" };
}

/** "15 March" or "15 March 1990". */
export function formatDayMonth(date: string | null | undefined, withYear = true): string {
  const p = splitDate(date);
  if (!p.day) return "";
  return `${p.day} ${MONTHS[Number(p.month) - 1]}${withYear && p.year ? ` ${p.year}` : ""}`;
}
