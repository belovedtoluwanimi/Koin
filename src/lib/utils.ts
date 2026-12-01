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

export function formatDate(d: Date | string | null | undefined, opts: { short?: boolean } = {}) {
  const date = toDate(d);
  if (!date) return "—";
  return (opts.short && date.getFullYear() === new Date().getFullYear() ? shortFmt : dateFmt).format(date);
}

export function formatDateTime(d: Date | string | null | undefined) {
  const date = toDate(d);
  if (!date) return "—";
  return `${formatDate(date, { short: true })}, ${timeFmt.format(date)}`;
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

/** `datetime-local` input value `hours` from now. */
export function localInputValue(hours: number) {
  const d = new Date(Date.now() + hours * 3600_000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
