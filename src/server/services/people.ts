import "server-only";
import { hasRealYear, UNKNOWN_YEAR } from "@/lib/dates";
import { and, asc, count, desc, eq, ilike, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import { q } from "@/server/db/sql";
import type { Tx } from "@/server/db";
import {
  attendance,
  discipleshipParticipants,
  discipleshipPathways,
  discipleshipProgress,
  discipleshipSteps,
  groupMembers,
  groups,
  householdMembers,
  households,
  organizationMemberships,
  people,
  roles,
  users,
} from "@/server/db/schema";
import { NotFoundError, ValidationError } from "@/server/errors";
import { recordActivity } from "./activity";
import { audit } from "./audit";
import { cleanCustomValues, customColumn, customValueToText, listCustomFields, resolveCustomValues, type CustomField, type CustomValues } from "./custom-fields";
import { assertWithinLimit } from "./limits";

/* ─────────────────────────── Validation ─────────────────────────── */

export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s().-]/g, ""))
  .refine((v) => v === "" || /^\+?[0-9]{7,15}$/.test(v), "Enter a valid phone number, e.g. +234 803 123 4567")
  .transform((v) => v || null);

const optionalText = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullish();
const optionalDate = z
  .string()
  .trim()
  .refine((v) => v === "" || !Number.isNaN(Date.parse(v)), "Enter a valid date")
  .transform((v) => v || null)
  .nullish();

export const personInput = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(80),
  lastName: z.string().trim().max(80).default(""),
  preferredName: optionalText(80),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(200)
    .refine((v) => v === "" || z.email().safeParse(v).success, "Enter a valid email address")
    .transform((v) => v || null)
    .nullish(),
  phone: phoneSchema.nullish(),
  dateOfBirth: optionalDate,
  gender: optionalText(30),
  address: optionalText(300),
  city: optionalText(100),
  status: z.enum(["visitor", "regular", "member", "inactive"]).default("visitor"),
  firstVisitAt: optionalDate,
  joinedAt: optionalDate,
  faithDecisionAt: optionalDate,
  assignedLeaderId: z.uuid().nullish().or(z.literal("").transform(() => null)),
  tags: z.array(z.string().trim().min(1).max(40)).max(30).default([]),
  ministries: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  notes: optionalText(5000),
  whatsappOptIn: z.boolean().default(false),
  smsOptIn: z.boolean().default(false),
  weddingAnniversary: optionalDate,
  maritalStatus: z
    .enum(["single", "married", "engaged", "widowed", "divorced", "separated", ""])
    .transform((v) => v || null)
    .nullish(),
  /** Unique in the church. Blank clears it. */
  membershipNumber: z
    .string()
    .trim()
    .max(30, "Keep the membership number under 30 characters")
    .transform((v) => v || null)
    .nullish(),
  /** The church's own fields as typed: { [fieldId]: text }. Checked against the fields in resolveCustomValues. */
  custom: z.record(z.string(), z.string()).optional(),
});
export type PersonInput = z.input<typeof personInput>;

export const displayName = (p: { firstName: string; lastName: string; preferredName?: string | null }) =>
  `${p.preferredName || p.firstName} ${p.lastName}`.trim();

/* ─────────────────────────── Team members ─────────────────────────── */

/** Ensures a user id is an active member of this church (prevents assigning to outsiders). */
export async function assertTeamMember(tx: Tx, orgId: string, userId: string | null | undefined) {
  if (!userId) return;
  const [m] = await tx
    .select({ id: organizationMemberships.id })
    .from(organizationMemberships)
    .where(
      and(
        eq(organizationMemberships.organizationId, orgId),
        eq(organizationMemberships.userId, userId),
        eq(organizationMemberships.status, "active"),
      ),
    )
    .limit(1);
  if (!m) throw new ValidationError("That team member isn't part of this church.");
}

/** Team members for assignment pickers. Returns only names and roles. */
export async function listAssignableTeam(ctx: Ctx) {
  return ctx.run((tx) =>
    tx
      .select({ id: users.id, name: users.name, role: roles.name, roleKey: roles.systemKey })
      .from(organizationMemberships)
      .innerJoin(users, eq(users.id, organizationMemberships.userId))
      .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
      .where(and(eq(organizationMemberships.organizationId, ctx.orgId), eq(organizationMemberships.status, "active")))
      .orderBy(asc(users.name)),
  );
}

/* ─────────────────────────── Queries ─────────────────────────── */

export function personSearchCondition(q: string): SQL | undefined {
  const term = q.trim().toLowerCase().slice(0, 100);
  if (!term) return undefined;
  const like = `%${term.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
  return or(
    sql`lower(${people.firstName} || ' ' || ${people.lastName}) like ${like}`,
    ilike(people.preferredName, like),
    ilike(people.email, like),
    ilike(people.phone, like),
    ilike(people.membershipNumber, like),
  );
}

export type PeopleFilter = {
  q?: string;
  status?: string;
  tag?: string;
  group?: string;
  ministry?: string;
  age?: string;
  gender?: string;
  /** Which date `from`/`to` apply to. */
  dateField?: string;
  /** A custom field and the value it must have ("*" = filled in, "-" = blank). */
  field?: string;
  value?: string;
  from?: string;
  to?: string;
  archived?: boolean;
  page?: number;
  pageSize?: number;
};

export const AGE_BANDS = [
  { key: "child", label: "Children (0–12)", min: 0, max: 12 },
  { key: "teen", label: "Teenagers (13–17)", min: 13, max: 17 },
  { key: "young", label: "Young adults (18–35)", min: 18, max: 35 },
  { key: "adult", label: "Adults (36–59)", min: 36, max: 59 },
  { key: "senior", label: "60 and over", min: 60, max: 200 },
  { key: "unknown", label: "Age not known", min: -1, max: -1 },
] as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** The WHERE clause for a people filter. Shared by the list, the export and bulk actions. */
export function peopleWhere(orgId: string, f: PeopleFilter) {
  const status = ["visitor", "regular", "member", "inactive"].includes(f.status ?? "") ? (f.status as "visitor" | "regular" | "member" | "inactive") : undefined;
  const band = AGE_BANDS.find((b) => b.key === f.age);
  const knownAge = sql`${people.dateOfBirth} is not null and extract(year from ${people.dateOfBirth}) > 1000`;
  const age = sql`extract(year from age(current_date, ${people.dateOfBirth}))`;
  const dateCol = f.dateField === "joined" ? people.joinedAt : people.firstVisitAt;
  const groupId = f.group && z.uuid().safeParse(f.group).success ? f.group : f.group === "none" ? "none" : undefined;
  return and(
    eq(people.organizationId, orgId),
    f.archived ? isNotNull(people.deletedAt) : isNull(people.deletedAt),
    status ? eq(people.status, status) : undefined,
    f.tag ? sql`${f.tag.toLowerCase()} = any(${people.tags})` : undefined,
    f.ministry ? sql`${f.ministry} = any(${people.ministries})` : undefined,
    f.gender === "unknown" ? sql`coalesce(${people.gender}, '') = ''` : f.gender ? eq(people.gender, f.gender) : undefined,
    band ? (band.key === "unknown" ? sql`not (${knownAge})` : sql`${knownAge} and ${age} between ${band.min} and ${band.max}`) : undefined,
    groupId === "none"
      ? sql`not exists (select 1 from ${groupMembers} gm join ${groups} g on g.id = gm.group_id and g.deleted_at is null where gm.person_id = ${q(people.id)})`
      : groupId
        ? sql`exists (select 1 from ${groupMembers} gm where gm.person_id = ${q(people.id)} and gm.group_id = ${groupId})`
        : undefined,
    customFieldCondition(f.field, f.value),
    f.from && DATE_RE.test(f.from) ? sql`${dateCol} >= ${f.from}::date` : undefined,
    f.to && DATE_RE.test(f.to) ? sql`${dateCol} <= ${f.to}::date` : undefined,
    f.q ? personSearchCondition(f.q) : undefined,
  );
}

function customFieldCondition(field: string | undefined, value: string | undefined) {
  if (!field || !z.uuid().safeParse(field).success || !value) return undefined;
  const v = value.trim().slice(0, 100);
  if (v === "*") return sql`coalesce(${people.custom} ->> ${field}, '') <> ''`;
  if (v === "-") return sql`coalesce(${people.custom} ->> ${field}, '') = ''`;
  return sql`lower(${people.custom} ->> ${field}) = ${v.toLowerCase()}`;
}

export async function listPeople(ctx: Ctx, f: PeopleFilter = {}) {
  ctx.require("people.view");
  if (f.archived) ctx.require("people.delete");
  const pageSize = Math.min(Math.max(f.pageSize ?? 25, 1), 100);
  const page = Math.max(f.page ?? 1, 1);
  const where = peopleWhere(ctx.orgId, f);
  return ctx.run(async (tx) => {
    const rows = await tx
      .select({
        id: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        preferredName: people.preferredName,
        email: people.email,
        phone: people.phone,
        status: people.status,
        tags: people.tags,
        photoFileId: people.photoFileId,
        firstVisitAt: people.firstVisitAt,
        createdAt: people.createdAt,
        deletedAt: people.deletedAt,
        mergedIntoId: people.mergedIntoId,
        leaderName: users.name,
        lastSeen: sql<string | null>`(select max(${attendance.date}) from ${attendance} where ${q(attendance.personId)} = ${q(people.id)})`,
        householdName: sql<string | null>`(select h.name from ${householdMembers} hm join ${households} h on h.id = hm.household_id where hm.person_id = ${q(people.id)})`,
      })
      .from(people)
      .leftJoin(users, eq(users.id, people.assignedLeaderId))
      .where(where)
      .orderBy(asc(people.firstName), asc(people.lastName))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [total] = await tx.select({ n: count() }).from(people).where(where);
    return { rows, total: total?.n ?? 0, page, pageSize };
  });
}

export async function peopleStatusCounts(ctx: Ctx) {
  ctx.require("people.view");
  return ctx.run(async (tx) => {
    const rows = await tx
      .select({ status: people.status, n: count() })
      .from(people)
      .where(and(eq(people.organizationId, ctx.orgId), isNull(people.deletedAt)))
      .groupBy(people.status);
    return Object.fromEntries(rows.map((r) => [r.status, r.n])) as Record<string, number>;
  });
}

export async function findPersonOrThrow(tx: Tx, orgId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw new NotFoundError("We couldn't find that person.");
  const [p] = await tx
    .select()
    .from(people)
    .where(and(eq(people.id, id), eq(people.organizationId, orgId), isNull(people.deletedAt)))
    .limit(1);
  if (!p) throw new NotFoundError("We couldn't find that person.");
  return p;
}

export async function getPersonProfile(ctx: Ctx, id: string) {
  ctx.require("people.view");
  return ctx.run(async (tx) => {
    const person = await findPersonOrThrow(tx, ctx.orgId, id);
    const [leader] = person.assignedLeaderId
      ? await tx.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, person.assignedLeaderId))
      : [];
    const personGroups = await tx
      .select({ id: groups.id, name: groups.name, kind: groups.kind })
      .from(groupMembers)
      .innerJoin(groups, eq(groups.id, groupMembers.groupId))
      .where(and(eq(groupMembers.personId, id), eq(groupMembers.organizationId, ctx.orgId), isNull(groups.deletedAt)));
    const pathways = ctx.can("discipleship.view")
      ? await tx
          .select({
            participantId: discipleshipParticipants.id,
            pathwayId: discipleshipPathways.id,
            name: discipleshipPathways.name,
            status: discipleshipParticipants.status,
            completed: sql<number>`(select count(*)::int from ${discipleshipProgress} join ${discipleshipSteps} on ${q(discipleshipSteps.id)} = ${q(discipleshipProgress.stepId)} where ${q(discipleshipProgress.participantId)} = ${q(discipleshipParticipants.id)} and ${q(discipleshipSteps.archivedAt)} is null)`,
            total: sql<number>`(select count(*)::int from ${discipleshipSteps} where ${q(discipleshipSteps.pathwayId)} = ${q(discipleshipPathways.id)} and ${q(discipleshipSteps.archivedAt)} is null)`,
          })
          .from(discipleshipParticipants)
          .innerJoin(discipleshipPathways, eq(discipleshipPathways.id, discipleshipParticipants.pathwayId))
          .where(and(eq(discipleshipParticipants.personId, id), eq(discipleshipParticipants.organizationId, ctx.orgId)))
      : [];
    const [lastSeen] = await tx
      .select({ date: sql<string | null>`max(${attendance.date})` })
      .from(attendance)
      .where(and(eq(attendance.personId, id), eq(attendance.organizationId, ctx.orgId)));
    return { person, leader: leader ?? null, groups: personGroups, pathways, lastSeen: lastSeen?.date ?? null };
  });
}

/* ─────────────────────────── Mutations ─────────────────────────── */

export async function createPerson(ctx: Ctx, raw: PersonInput, tx?: Tx) {
  ctx.require("people.create");
  const input = personInput.parse(raw);
  const { custom: rawCustom, ...fields } = input;
  const exec = async (t: Tx) => {
    await assertWithinLimit(t, ctx.orgId, "people");
    await assertTeamMember(t, ctx.orgId, input.assignedLeaderId);
    await assertMemberNumberFree(t, ctx.orgId, fields.membershipNumber);
    const custom = rawCustom ? await resolveCustomValues(t, ctx.orgId, rawCustom) : undefined;
    const [p] = await t
      .insert(people)
      .values({ ...fields, ...(custom ? { custom } : {}), organizationId: ctx.orgId, createdById: ctx.userId })
      .returning();
    await recordActivity(t, ctx, {
      personId: p!.id,
      type: "person.created",
      summary: `Added to KOIN`,
      permission: "people.view",
      resourceType: "person",
      resourceId: p!.id,
    });
    if (recentDecision(p!.faithDecisionAt)) await personTriggers(ctx, t, p!.id, { faith: p!.faithDecisionAt });
    return p!;
  };
  return tx ? exec(tx) : ctx.run(exec);
}

/** Membership numbers are unique within a church. */
async function assertMemberNumberFree(tx: Tx, orgId: string, num: string | null | undefined, exceptId?: string) {
  if (!num) return;
  const [taken] = await tx
    .select({ id: people.id, firstName: people.firstName, lastName: people.lastName, preferredName: people.preferredName })
    .from(people)
    .where(and(eq(people.organizationId, orgId), eq(people.membershipNumber, num), exceptId ? sql`${people.id} <> ${exceptId}` : undefined))
    .limit(1);
  if (taken) throw new ValidationError(`Membership number ${num} already belongs to ${displayName(taken)}.`, { membershipNumber: ["Already used"] });
}

/** A faith decision recorded with a date in the last 30 days (not an old date typed in or imported). */
function recentDecision(date: string | null | undefined) {
  return !!date && Date.parse(date) >= Date.now() - 30 * 86_400_000;
}

/** Faith decisions and new members start the church's automations. Loaded lazily: the engine depends on this module. */
async function personTriggers(ctx: Ctx, tx: Tx, personId: string, what: { faith?: string | null; member?: boolean }) {
  const { fireTrigger } = await import("./automation-engine");
  if (what.faith) await fireTrigger(ctx, tx, "faith_decision", { personId }, `faith:${personId}:${what.faith}`);
  if (what.member) await fireTrigger(ctx, tx, "became_member", { personId }, `member:${personId}`);
}

export async function updatePerson(ctx: Ctx, id: string, raw: Partial<PersonInput>) {
  ctx.require("people.edit");
  const parsed = personInput.partial().parse(raw);
  // Only the fields that were sent: zod fills in defaults (status, tags…) for missing ones.
  const input = Object.fromEntries(Object.entries(parsed).filter(([k]) => k in raw)) as typeof parsed;
  const { custom: rawCustom, ...fields } = input;
  return ctx.run(async (tx) => {
    const before = await findPersonOrThrow(tx, ctx.orgId, id);
    await assertTeamMember(tx, ctx.orgId, input.assignedLeaderId);
    if (fields.membershipNumber !== undefined) await assertMemberNumberFree(tx, ctx.orgId, fields.membershipNumber, id);
    // A STOP reply can only be undone by the person (replying START), not by an edit.
    if (before.whatsappOptOutAt && fields.whatsappOptIn) fields.whatsappOptIn = false;
    const custom = rawCustom ? await resolveCustomValues(tx, ctx.orgId, rawCustom, before.custom as CustomValues) : undefined;
    const [p] = await tx
      .update(people)
      // A new phone number clears a "wrong number" flag.
      .set({ ...fields, ...(custom ? { custom } : {}), ...(fields.phone !== undefined && fields.phone !== before.phone ? { phoneFlaggedAt: null } : {}) })
      .where(and(eq(people.id, id), eq(people.organizationId, ctx.orgId)))
      .returning();
    const faith = input.faithDecisionAt && input.faithDecisionAt !== before.faithDecisionAt && recentDecision(input.faithDecisionAt) ? input.faithDecisionAt : null;
    const member = input.status === "member" && before.status !== "member";
    if (faith || member) await personTriggers(ctx, tx, id, { faith, member });
    if (input.status && input.status !== before.status) {
      await recordActivity(tx, ctx, {
        personId: id,
        type: "person.status",
        summary: `Status changed to ${input.status}`,
        permission: "people.view",
        resourceType: "person",
        resourceId: id,
      });
    }
    return p!;
  });
}

export async function archivePerson(ctx: Ctx, id: string) {
  ctx.require("people.delete");
  await ctx.run(async (tx) => {
    const p = await findPersonOrThrow(tx, ctx.orgId, id);
    await tx.update(people).set({ deletedAt: new Date() }).where(and(eq(people.id, id), eq(people.organizationId, ctx.orgId)));
    await audit(tx, ctx, {
      action: "person.deleted",
      summary: `Archived ${displayName(p)}`,
      resourceType: "person",
      resourceId: id,
    });
  });
}

export async function recordAttendance(
  ctx: Ctx,
  input: { personIds: string[]; date: string; kind: "service" | "group" | "class" | "event"; groupId?: string },
  tx?: Tx,
) {
  const ids = [...new Set(input.personIds)].filter((v) => z.uuid().safeParse(v).success);
  if (ids.length === 0) return 0;
  const exec = async (t: Tx) => {
    const valid = await t
      .select({ id: people.id })
      .from(people)
      .where(and(eq(people.organizationId, ctx.orgId), inArray(people.id, ids), isNull(people.deletedAt)));
    // Recording the same person twice for the same day/meeting would double-count them in reports.
    const already = await t
      .select({ id: attendance.personId })
      .from(attendance)
      .where(
        and(
          eq(attendance.organizationId, ctx.orgId),
          eq(attendance.kind, input.kind),
          eq(attendance.date, input.date),
          input.groupId ? eq(attendance.groupId, input.groupId) : isNull(attendance.groupId),
          inArray(
            attendance.personId,
            valid.map((v) => v.id),
          ),
        ),
      );
    const seen = new Set(already.map((a) => a.id));
    const fresh = valid.filter((v) => !seen.has(v.id));
    if (fresh.length === 0) return 0;
    await t.insert(attendance).values(
      fresh.map((v) => ({
        organizationId: ctx.orgId,
        personId: v.id,
        kind: input.kind,
        groupId: input.groupId ?? null,
        date: input.date,
        recordedById: ctx.userId,
      })),
    );
    return fresh.length;
  };
  return tx ? exec(tx) : ctx.run(exec);
}

/* ─────────────────────────── Import / export ─────────────────────────── */


/** Minimal RFC 4180 CSV parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  row.push(field);
  if (row.some((v) => v.trim() !== "")) rows.push(row);
  return rows;
}

export type ImportPreviewRow = {
  line: number;
  data: PersonInput;
  errors: string[];
  duplicateOf?: string;
  /** Sunday school class and house fellowship named in the file. */
  groups?: { id: string; name: string }[];
  /** Things that don't stop the import (for example a class name KOIN doesn't know). */
  warnings?: string[];
};

/** Every column the import reads, in the order KOIN's export and sample file write them. */
export const IMPORT_COLUMNS = [
  "first_name",
  "last_name",
  "preferred_name",
  "email",
  "phone",
  "whatsapp_opt_in",
  "sms_opt_in",
  "status",
  "membership_number",
  "gender",
  "date_of_birth",
  "marital_status",
  "wedding_anniversary",
  "address",
  "city",
  "first_visit",
  "joined",
  "faith_decision",
  "sunday_school_class",
  "house_fellowship",
  "ministries",
  "tags",
  "notes",
] as const;

/** "--MM-DD" means a date with no year (a birthday or anniversary). */
const importDate = (v: string) => v.replace(/^--(\d{2}-\d{2})$/, `${UNKNOWN_YEAR}-$1`);
const exportDate = (v: string | null) => (v && !hasRealYear(v) ? `--${v.slice(5)}` : v);
const list = (v: string) =>
  v
    .split(/[;|]/)
    .map((t) => t.trim())
    .filter(Boolean);
/** The CSV column for each of the church's own fields (avoiding the built-in names). */
export function customColumns(fields: CustomField[]) {
  const used = new Set<string>(IMPORT_COLUMNS);
  return fields.map((field) => {
    let column = customColumn(field.label);
    if (used.has(column)) column = `field_${column}`;
    while (used.has(column)) column = `${column}_`;
    used.add(column);
    return { field, column };
  });
}
const GENDERS: Record<string, string> = { f: "female", female: "female", woman: "female", m: "male", male: "male", man: "male" };

export async function previewImport(ctx: Ctx, csv: string) {
  ctx.require("people.create");
  if (csv.length > 2_000_000) throw new ValidationError("That file is too large. Import up to 5,000 people at a time.");
  const rows = parseCsv(csv.replace(/^﻿/, ""));
  if (rows.length < 2) throw new ValidationError("The file needs a header row and at least one person.");
  const header = rows[0]!.map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  if (!header.includes("first_name")) throw new ValidationError("The header row must include a first_name column.");
  const body = rows.slice(1, 5001);
  const col = (r: string[], ...names: string[]) => {
    const i = header.findIndex((h) => names.includes(h));
    // Spreadsheets (and our own export) prefix values like "+234…" with an
    // apostrophe so they aren't read as formulas — strip it back off.
    return i >= 0 ? (r[i] ?? "").trim().replace(/^'(?=[=+\-@])/, "") : "";
  };

  const fields = await ctx.run((tx) => listCustomFields(ctx, { tx }));
  const extra = customColumns(fields);

  // Classes and fellowships are matched by name (any capitalisation).
  const groupRows = await ctx.run((tx) =>
    tx
      .select({ id: groups.id, name: groups.name, kind: groups.kind })
      .from(groups)
      .where(and(eq(groups.organizationId, ctx.orgId), isNull(groups.deletedAt), inArray(groups.kind, ["sunday_school", "house_fellowship"]))),
  );
  const findGroup = (kind: string, name: string) => groupRows.find((g) => g.kind === kind && g.name.trim().toLowerCase() === name.trim().toLowerCase());

  const parsed: ImportPreviewRow[] = body.map((r, idx) => {
    const optIn = col(r, "whatsapp_opt_in", "whatsapp").toLowerCase();
    const gender = col(r, "gender").toLowerCase();
    const data: PersonInput = {
      firstName: col(r, "first_name"),
      lastName: col(r, "last_name"),
      preferredName: col(r, "preferred_name"),
      email: col(r, "email"),
      phone: col(r, "phone"),
      whatsappOptIn: ["yes", "y", "true", "1"].includes(optIn),
      smsOptIn: ["yes", "y", "true", "1"].includes(col(r, "sms_opt_in", "sms").toLowerCase()),
      status: (col(r, "status").toLowerCase() || "regular") as PersonInput["status"],
      gender: GENDERS[gender] ?? gender,
      // "--MM-DD" (no year), as the export writes it.
      dateOfBirth: importDate(col(r, "date_of_birth", "birthday")),
      maritalStatus: col(r, "marital_status").toLowerCase() as PersonInput["maritalStatus"],
      weddingAnniversary: importDate(col(r, "wedding_anniversary", "anniversary")),
      address: col(r, "address", "home_address"),
      city: col(r, "city", "area"),
      firstVisitAt: col(r, "first_visit", "first_visit_at"),
      joinedAt: col(r, "joined", "joined_at"),
      faithDecisionAt: col(r, "faith_decision", "faith_decision_at"),
      ministries: list(col(r, "ministries")),
      tags: list(col(r, "tags")),
      notes: col(r, "notes"),
      membershipNumber: col(r, "membership_number", "member_number", "membership_no"),
      ...(extra.length ? { custom: Object.fromEntries(extra.map((c) => [c.field.id, col(r, c.column)])) } : {}),
    };
    const placed: { id: string; name: string }[] = [];
    const placeWarnings: string[] = [];
    for (const [kind, column, what] of [
      ["sunday_school", "sunday_school_class", "Sunday school class"],
      ["house_fellowship", "house_fellowship", "house fellowship"],
    ] as const) {
      const name = col(r, column);
      if (!name) continue;
      const g = findGroup(kind, name);
      if (g) placed.push({ id: g.id, name: g.name });
      else placeWarnings.push(`No ${what} called “${name}”, so they won't be placed. Create it in Groups first, or check the spelling.`);
    }
    const res = personInput.safeParse(data);
    return {
      line: idx + 2,
      data,
      errors: [
        ...(res.success ? [] : res.error.issues.map((i) => `${i.path.join(".") || "row"}: ${i.message}`)),
        ...Object.values(cleanCustomValues(fields, data.custom ?? {}).errors),
      ],
      groups: placed,
      warnings: placeWarnings,
    };
  });

  // Duplicate detection: within the file and against existing people (email or phone).
  const emails = parsed.map((p) => (p.data.email || "").toLowerCase()).filter(Boolean);
  const phones = parsed.map((p) => (p.data.phone || "").replace(/[\s().-]/g, "")).filter(Boolean);
  const existing = await ctx.run((tx) =>
    tx
      .select({ id: people.id, email: people.email, phone: people.phone, firstName: people.firstName, lastName: people.lastName })
      .from(people)
      .where(
        and(
          eq(people.organizationId, ctx.orgId),
          isNull(people.deletedAt),
          or(
            emails.length ? inArray(people.email, emails) : sql`false`,
            phones.length ? inArray(people.phone, phones) : sql`false`,
          ),
        ),
      ),
  );
  const numbers = parsed.map((p) => (p.data.membershipNumber || "").trim()).filter(Boolean);
  const takenNumbers = numbers.length
    ? await ctx.run((tx) =>
        tx
          .select({ num: people.membershipNumber, firstName: people.firstName, lastName: people.lastName })
          .from(people)
          .where(and(eq(people.organizationId, ctx.orgId), inArray(people.membershipNumber, numbers))),
      )
    : [];
  const seen = new Map<string, number>();
  for (const row of parsed) {
    const num = (row.data.membershipNumber || "").trim();
    const owner = num && takenNumbers.find((t) => t.num === num);
    if (owner) row.errors.push(`Membership number ${num} already belongs to ${`${owner.firstName} ${owner.lastName}`.trim()}`);
    if (num) {
      if (seen.has(`n:${num}`)) row.errors.push(`Membership number ${num} is also on line ${seen.get(`n:${num}`)}`);
      else seen.set(`n:${num}`, row.line);
    }
    const email = (row.data.email || "").toLowerCase();
    const phone = (row.data.phone || "").replace(/[\s().-]/g, "");
    const match = existing.find((e) => (email && e.email === email) || (phone && e.phone === phone));
    if (match) row.duplicateOf = `${match.firstName} ${match.lastName}`.trim();
    for (const k of [email && `e:${email}`, phone && `p:${phone}`].filter(Boolean) as string[]) {
      if (seen.has(k)) row.errors.push(`Duplicate of line ${seen.get(k)} in this file`);
      else seen.set(k, row.line);
    }
  }
  return {
    rows: parsed,
    valid: parsed.filter((r) => r.errors.length === 0 && !r.duplicateOf).length,
    invalid: parsed.filter((r) => r.errors.length > 0).length,
    duplicates: parsed.filter((r) => r.duplicateOf).length,
  };
}

export async function commitImport(ctx: Ctx, csv: string) {
  const preview = await previewImport(ctx, csv);
  const valid = preview.rows.filter((r) => r.errors.length === 0 && !r.duplicateOf);
  if (valid.length === 0) throw new ValidationError("There are no new, valid people to import.");
  await ctx.run(async (tx) => {
    await assertWithinLimit(tx, ctx.orgId, "people", valid.length);
    const fields = await listCustomFields(ctx, { tx });
    const values = valid.map((r) => {
      const { custom, ...rest } = personInput.parse(r.data);
      return { ...rest, custom: cleanCustomValues(fields, custom ?? {}).values, organizationId: ctx.orgId, createdById: ctx.userId };
    });
    const ids: string[] = [];
    for (let i = 0; i < values.length; i += 500) {
      const rows = await tx.insert(people).values(values.slice(i, i + 500)).returning({ id: people.id });
      ids.push(...rows.map((x) => x.id));
    }
    // Place people in the Sunday school class and house fellowship named in the file.
    const memberships = valid.flatMap((r, i) => (r.groups ?? []).map((g) => ({ organizationId: ctx.orgId, groupId: g.id, personId: ids[i]! })));
    for (let i = 0; i < memberships.length; i += 500) await tx.insert(groupMembers).values(memberships.slice(i, i + 500)).onConflictDoNothing();
    await audit(tx, ctx, {
      action: "people.imported",
      summary: `Imported ${valid.length} people from CSV (${preview.duplicates} duplicates and ${preview.invalid} invalid rows skipped)`,
      resourceType: "person",
      metadata: { imported: valid.length, duplicates: preview.duplicates, invalid: preview.invalid },
    });
  });
  return { imported: valid.length, skipped: preview.rows.length - valid.length };
}

const csvCell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : String(v);
  // Neutralise spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * Exports the directory. Contains only directory fields — never pastoral
 * notes, care, or prayer content. Every export is written to the audit log.
 */
export async function exportPeopleCsv(ctx: Ctx, ip?: string, filter: PeopleFilter = {}): Promise<string> {
  ctx.require("people.export");
  return ctx.run(async (tx) => {
    const rows = await tx
      .select({
        id: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        preferredName: people.preferredName,
        email: people.email,
        phone: people.phone,
        whatsappOptIn: people.whatsappOptIn,
        smsOptIn: people.smsOptIn,
        status: people.status,
        membershipNumber: people.membershipNumber,
        custom: people.custom,
        gender: people.gender,
        dateOfBirth: people.dateOfBirth,
        maritalStatus: people.maritalStatus,
        weddingAnniversary: people.weddingAnniversary,
        address: people.address,
        city: people.city,
        firstVisitAt: people.firstVisitAt,
        joinedAt: people.joinedAt,
        faithDecisionAt: people.faithDecisionAt,
        ministries: people.ministries,
        tags: people.tags,
      })
      .from(people)
      .where(peopleWhere(ctx.orgId, { ...filter, archived: false }))
      .orderBy(asc(people.lastName), asc(people.firstName));
    const placements = await tx
      .select({ personId: groupMembers.personId, name: groups.name, kind: groups.kind })
      .from(groupMembers)
      .innerJoin(groups, eq(groups.id, groupMembers.groupId))
      .where(and(eq(groupMembers.organizationId, ctx.orgId), isNull(groups.deletedAt), inArray(groups.kind, ["sunday_school", "house_fellowship"])));
    const groupOf = (personId: string, kind: string) => placements.find((g) => g.personId === personId && g.kind === kind)?.name ?? "";
    await audit(
      tx,
      ctx,
      { action: "people.exported", summary: `Exported ${rows.length} people to CSV`, resourceType: "person", metadata: { count: rows.length } },
      ip,
    );
    // Pastoral notes are never exported (the import accepts them, for moving from another system).
    const extra = customColumns(await listCustomFields(ctx, { tx }));
    const header = [...IMPORT_COLUMNS.filter((c) => c !== "notes"), ...extra.map((c) => c.column)];
    const lines = rows.map((r) =>
      [
        r.firstName,
        r.lastName,
        r.preferredName,
        r.email,
        r.phone,
        r.whatsappOptIn ? "yes" : "no",
        r.smsOptIn ? "yes" : "no",
        r.status,
        r.membershipNumber,
        r.gender,
        exportDate(r.dateOfBirth),
        r.maritalStatus,
        exportDate(r.weddingAnniversary),
        r.address,
        r.city,
        r.firstVisitAt,
        r.joinedAt,
        r.faithDecisionAt,
        groupOf(r.id, "sunday_school"),
        groupOf(r.id, "house_fellowship"),
        (r.ministries ?? []).join(";"),
        r.tags.join(";"),
        ...extra.map((c) => customValueToText(c.field, (r.custom as CustomValues)[c.field.id])),
      ]
        .map(csvCell)
        .join(","),
    );
    return [header.join(","), ...lines].join("\n");
  });
}

export async function allTags(ctx: Ctx) {
  ctx.require("people.view");
  const rows = await ctx.run((tx) =>
    tx
      .select({ tag: sql<string>`unnest(${people.tags})`.as("tag"), n: count() })
      .from(people)
      .where(and(eq(people.organizationId, ctx.orgId), isNull(people.deletedAt)))
      .groupBy(sql`1`)
      .orderBy(desc(count()))
      .limit(30),
  );
  return rows.map((r) => r.tag);
}
