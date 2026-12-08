import "server-only";
import { and, desc, eq, gte, ilike, isNull, like, lt, or, sql } from "drizzle-orm";
import { addDays, zonedToUtc } from "@/lib/dates";
import { csvCell } from "@/lib/report-period";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { auditLogs, users } from "@/server/db/schema";
import { churchCalendar } from "./calendar";

export type AuditEntry = {
  action: string;
  summary: string;
  resourceType?: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
};

/** Writes an audit entry inside the caller's transaction so it commits atomically with the change. */
export async function audit(tx: Tx, ctx: Pick<Ctx, "orgId" | "userId">, entry: AuditEntry, ip?: string) {
  await tx.insert(auditLogs).values({
    organizationId: ctx.orgId,
    actorId: ctx.userId,
    action: entry.action,
    summary: entry.summary,
    resourceType: entry.resourceType,
    resourceId: entry.resourceId,
    metadata: entry.metadata ?? {},
    ipAddress: ip,
  });
}

/** Plain-language names for the kinds of entry (the part of the action before the first dot). */
const KIND_LABELS: Record<string, string> = {
  user: "Sign-ins and accounts",
  role: "Roles and permissions",
  security: "Security settings",
  organization: "Church settings",
  settings: "Church settings",
  billing: "Billing",
  integration: "Integrations",
  person: "People",
  people: "People",
  report: "Reports and exports",
  donation: "Giving",
  giving: "Giving",
  fund: "Giving",
  care: "Care",
  prayer: "Prayer",
  automation: "Automations",
  template: "Message templates",
  broadcast: "Broadcasts",
  announcement: "Announcements",
  event: "Events",
  group: "Groups",
  attendance: "Attendance",
  discipleship: "Discipleship",
  serving: "Serving",
  service: "Services",
  custom_field: "Profile fields",
  file: "Files",
  network: "Network",
  member: "Member app",
  audit: "Audit log",
};
export const kindLabel = (kind: string) => KIND_LABELS[kind] ?? kind.charAt(0).toUpperCase() + kind.slice(1).replace(/_/g, " ");
/** Every action prefix shown under one label, so "Giving" finds donation.*, giving.* and fund.* entries. */
const kindsFor = (kind: string) => {
  const label = kindLabel(kind);
  return [...new Set([kind, ...Object.keys(KIND_LABELS).filter((k) => KIND_LABELS[k] === label)])];
};

export type AuditFilters = {
  /** A team member's user id, or "system" for things KOIN did itself. */
  actor?: string;
  /** An action prefix, e.g. "user" or "donation". */
  kind?: string;
  /** Days (YYYY-MM-DD) in the church's time zone, inclusive. */
  from?: string;
  to?: string;
  /** Words in the description. */
  q?: string;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Keeps only well-formed filters (they come from the address bar). */
export function cleanAuditFilters(raw: Record<string, string | undefined>): AuditFilters {
  const f: AuditFilters = {};
  if (raw.actor === "system" || (raw.actor && UUID.test(raw.actor))) f.actor = raw.actor;
  if (raw.kind && /^[a-z_]{1,40}$/.test(raw.kind)) f.kind = raw.kind;
  if (raw.from && DAY.test(raw.from)) f.from = raw.from;
  if (raw.to && DAY.test(raw.to)) f.to = raw.to;
  const q = raw.q?.trim().slice(0, 100);
  if (q) f.q = q;
  return f;
}

async function conditions(tx: Tx, orgId: string, f: AuditFilters) {
  const { timezone } = await churchCalendar(tx, orgId);
  const out = [eq(auditLogs.organizationId, orgId)];
  if (f.actor === "system") out.push(isNull(auditLogs.actorId));
  else if (f.actor) out.push(eq(auditLogs.actorId, f.actor));
  if (f.kind) out.push(or(...kindsFor(f.kind).map((k) => like(auditLogs.action, `${k}.%`)))!);
  const from = f.from ? zonedToUtc(`${f.from}T00:00`, timezone) : null;
  const to = f.to ? zonedToUtc(`${addDays(f.to, 1)}T00:00`, timezone) : null;
  if (from) out.push(gte(auditLogs.createdAt, from));
  if (to) out.push(lt(auditLogs.createdAt, to));
  if (f.q) out.push(ilike(auditLogs.summary, `%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`));
  return out;
}

const columns = {
  id: auditLogs.id,
  action: auditLogs.action,
  summary: auditLogs.summary,
  resourceType: auditLogs.resourceType,
  createdAt: auditLogs.createdAt,
  ipAddress: auditLogs.ipAddress,
  actorName: users.name,
  actorEmail: users.email,
};

export async function listAuditLog(ctx: Ctx, opts: { before?: Date; limit?: number; filters?: AuditFilters } = {}) {
  ctx.require("audit.view");
  const limit = Math.min(opts.limit ?? 50, 100);
  return ctx.run(async (tx) => {
    const where = await conditions(tx, ctx.orgId, opts.filters ?? {});
    if (opts.before) where.push(lt(auditLogs.createdAt, opts.before));
    return tx
      .select(columns)
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorId))
      .where(and(...where))
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit);
  });
}

/** Who and what appears in this church's log, for the filter lists. */
export async function auditFilterOptions(ctx: Ctx) {
  ctx.require("audit.view");
  return ctx.run(async (tx) => {
    const actors = await tx
      .selectDistinct({ id: users.id, name: users.name })
      .from(auditLogs)
      .innerJoin(users, eq(users.id, auditLogs.actorId))
      .where(eq(auditLogs.organizationId, ctx.orgId))
      .orderBy(users.name);
    const prefixes = await tx
      .selectDistinct({ kind: sql<string>`split_part(${auditLogs.action}, '.', 1)` })
      .from(auditLogs)
      .where(eq(auditLogs.organizationId, ctx.orgId));
    // One entry per label, keyed by its first prefix.
    const kinds = new Map<string, string>();
    for (const { kind } of prefixes) {
      const label = kindLabel(kind);
      if (![...kinds.values()].includes(label)) kinds.set(kind, label);
    }
    return { actors, kinds: [...kinds].map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label)) };
  });
}

const EXPORT_LIMIT = 50_000;

/** The filtered log as CSV (newest first). Exporting is itself recorded in the log. */
export async function exportAuditCsv(ctx: Ctx, filters: AuditFilters, ip?: string) {
  ctx.require("audit.view");
  return ctx.run(async (tx) => {
    const { timezone } = await churchCalendar(tx, ctx.orgId);
    const rows = await tx
      .select(columns)
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorId))
      .where(and(...(await conditions(tx, ctx.orgId, filters))))
      .orderBy(desc(auditLogs.createdAt))
      .limit(EXPORT_LIMIT);
    const described = [
      filters.from || filters.to ? `${filters.from ?? "the start"} to ${filters.to ?? "today"}` : null,
      filters.kind ? kindLabel(filters.kind) : null,
      filters.actor ? (filters.actor === "system" ? "KOIN system" : "one person") : null,
      filters.q ? `"${filters.q}"` : null,
    ].filter(Boolean);
    await audit(tx, ctx, { action: "audit.exported", summary: `Exported the audit log (${rows.length} entries${described.length ? `; ${described.join(", ")}` : ""})`, metadata: { ...filters, rows: rows.length } }, ip);
    const local = (d: Date) => {
      const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(d).map((p) => [p.type, p.value]));
      return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
    };
    const head = [`When (${timezone})`, "Who", "Email", "What", "Kind", "Action", "IP address"];
    const lines = rows.map((r) => [local(r.createdAt), r.actorName ?? "KOIN system", r.actorEmail ?? "", r.summary, kindLabel(r.action.split(".")[0]!), r.action, r.ipAddress ?? ""].map(csvCell).join(","));
    return [head.map(csvCell).join(","), ...lines].join("\n") + "\n";
  });
}
