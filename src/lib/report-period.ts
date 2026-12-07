import { addDays, zonedToUtc } from "@/lib/dates";

/** The one definition of "return rate", shown wherever the number appears. */
export const RETURN_RATE_DEFINITION = "First-time visitors who came back to a service or group within four weeks of their first visit.";
export const RETURN_WINDOW_DAYS = 28;

export const REPORT_PRESETS = [7, 30, 90, 365] as const;
const MAX_DAYS = 366;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export type ReportPeriod = {
  /** First and last day, inclusive, in the church's time zone. */
  from: string;
  to: string;
  days: number;
  preset: number | null;
  /** The same instants as UTC: start of `from`, start of the day after `to`. */
  start: Date;
  end: Date;
  /** The equally long period before, for comparisons. */
  prevStart: Date;
  today: string;
  timezone: string;
};

const valid = (d: string | undefined) => !!d && DATE.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400_000);

/**
 * Reads ?days= or ?from=&to= into a period. Anything odd falls back to the
 * last 30 days; dates after today are pulled back to today; ranges are capped
 * at a year.
 */
export function parsePeriod(input: { days?: string; from?: string; to?: string }, today: string, timezone: string): ReportPeriod {
  let from: string;
  let to: string;
  let preset: number | null = null;
  if (valid(input.from) || valid(input.to)) {
    to = valid(input.to) && input.to! < today ? input.to! : today;
    from = valid(input.from) ? input.from! : addDays(to, -29);
    if (from > to) [from, to] = [to, from];
    if (daysBetween(from, to) + 1 > MAX_DAYS) from = addDays(to, -(MAX_DAYS - 1));
  } else {
    preset = (REPORT_PRESETS as readonly number[]).includes(Number(input.days)) ? Number(input.days) : 30;
    to = today;
    from = addDays(today, -(preset - 1));
  }
  const days = daysBetween(from, to) + 1;
  const at = (d: string) => zonedToUtc(`${d}T00:00`, timezone) ?? new Date(`${d}T00:00:00Z`);
  const start = at(from);
  return { from, to, days, preset, start, end: at(addDays(to, 1)), prevStart: at(addDays(from, -days)), today, timezone };
}

/** How many times a weekday ("Wednesday") falls between two dates, inclusive. */
export function countWeekdays(weekday: number, from: string, to: string): number {
  if (from > to) return 0;
  const first = new Date(`${from}T00:00:00Z`).getUTCDay();
  const offset = (weekday - first + 7) % 7;
  const span = daysBetween(from, to);
  return offset > span ? 0 : Math.floor((span - offset) / 7) + 1;
}

/** A cell for a CSV file: quoted when needed, and safe from spreadsheet formulas. */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
