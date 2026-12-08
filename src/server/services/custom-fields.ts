import "server-only";
import { and, asc, count, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { customFields } from "@/server/db/schema";
import { NotFoundError, ValidationError } from "@/server/errors";
import { audit } from "./audit";

/** The kinds of profile field a church can add. */
export const CUSTOM_FIELD_TYPES = [
  { key: "text", label: "Text" },
  { key: "number", label: "Number" },
  { key: "date", label: "Date" },
  { key: "select", label: "Choice from a list" },
  { key: "yes_no", label: "Yes / no" },
] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number]["key"];
export const MAX_CUSTOM_FIELDS = 30;

export type CustomField = { id: string; label: string; type: CustomFieldType; options: string[]; archived: boolean };
export type CustomValues = Record<string, string | number | boolean>;

const fieldInput = z.object({
  label: z.string().trim().min(1, "Give the field a name").max(60, "Keep the name under 60 characters"),
  type: z.enum(["text", "number", "date", "select", "yes_no"]),
  options: z.array(z.string().trim().min(1).max(60)).max(40, "Up to 40 choices").default([]),
});

const toField = (r: typeof customFields.$inferSelect): CustomField => ({
  id: r.id,
  label: r.label,
  type: r.type as CustomFieldType,
  options: r.options,
  archived: !!r.archivedAt,
});

async function fieldsIn(tx: Tx, orgId: string, includeArchived: boolean) {
  const rows = await tx
    .select()
    .from(customFields)
    .where(and(eq(customFields.organizationId, orgId), includeArchived ? undefined : isNull(customFields.archivedAt)))
    .orderBy(asc(customFields.position), asc(customFields.createdAt));
  return rows.map(toField);
}

/** The church's profile fields, in order. Archived ones are left out unless asked for. */
export async function listCustomFields(ctx: Ctx, opts: { includeArchived?: boolean; tx?: Tx } = {}) {
  const exec = (tx: Tx) => fieldsIn(tx, ctx.orgId, !!opts.includeArchived);
  return opts.tx ? exec(opts.tx) : ctx.run(exec);
}

/** Adds a field (id null) or renames one / changes its choices. A field's type can't change once it exists. */
export async function saveCustomField(ctx: Ctx, id: string | null, raw: z.input<typeof fieldInput>) {
  ctx.require("organization.manage");
  const input = fieldInput.parse(raw);
  const options = [...new Set(input.options)];
  if (input.type === "select" && options.length < 2) throw new ValidationError("Add at least two choices, one per line.", { options: ["At least two choices"] });
  return ctx.run(async (tx) => {
    const all = await fieldsIn(tx, ctx.orgId, true);
    const clash = all.find((f) => f.id !== id && f.label.toLowerCase() === input.label.toLowerCase());
    if (clash) throw new ValidationError(`There's already a field called “${clash.label}”${clash.archived ? " (hidden)" : ""}.`, { label: ["Already used"] });
    if (id) {
      const before = all.find((f) => f.id === id);
      if (!before) throw new NotFoundError("We couldn't find that field.");
      await tx
        .update(customFields)
        .set({ label: input.label, options: before.type === "select" ? options : [] })
        .where(and(eq(customFields.id, id), eq(customFields.organizationId, ctx.orgId)));
      await audit(tx, ctx, { action: "custom_field.updated", summary: `Updated profile field “${input.label}”`, resourceType: "custom_field", resourceId: id });
      return id;
    }
    if (all.filter((f) => !f.archived).length >= MAX_CUSTOM_FIELDS) throw new ValidationError(`A church can have up to ${MAX_CUSTOM_FIELDS} profile fields. Hide one you no longer use first.`);
    const [row] = await tx
      .insert(customFields)
      .values({ organizationId: ctx.orgId, label: input.label, type: input.type, options: input.type === "select" ? options : [], position: all.length })
      .returning({ id: customFields.id });
    await audit(tx, ctx, { action: "custom_field.created", summary: `Added profile field “${input.label}”`, resourceType: "custom_field", resourceId: row!.id });
    return row!.id;
  });
}

/** Hides a field from forms (values already entered are kept) or brings it back. */
export async function setCustomFieldArchived(ctx: Ctx, id: string, archived: boolean) {
  ctx.require("organization.manage");
  if (!z.uuid().safeParse(id).success) throw new NotFoundError("We couldn't find that field.");
  await ctx.run(async (tx) => {
    if (!archived) {
      const [c] = await tx
        .select({ n: count() })
        .from(customFields)
        .where(and(eq(customFields.organizationId, ctx.orgId), isNull(customFields.archivedAt)));
      if ((c?.n ?? 0) >= MAX_CUSTOM_FIELDS) throw new ValidationError(`A church can have up to ${MAX_CUSTOM_FIELDS} profile fields in use.`);
    }
    const [row] = await tx
      .update(customFields)
      .set({ archivedAt: archived ? new Date() : null })
      .where(and(eq(customFields.id, id), eq(customFields.organizationId, ctx.orgId)))
      .returning({ label: customFields.label });
    if (!row) throw new NotFoundError("We couldn't find that field.");
    await audit(tx, ctx, {
      action: archived ? "custom_field.archived" : "custom_field.restored",
      summary: `${archived ? "Hid" : "Restored"} profile field “${row.label}”`,
      resourceType: "custom_field",
      resourceId: id,
    });
  });
}

/** Moves a field one place up or down. */
export async function moveCustomField(ctx: Ctx, id: string, dir: "up" | "down") {
  ctx.require("organization.manage");
  await ctx.run(async (tx) => {
    const all = await fieldsIn(tx, ctx.orgId, true);
    const i = all.findIndex((f) => f.id === id);
    if (i < 0) throw new NotFoundError("We couldn't find that field.");
    const j = dir === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= all.length) return;
    [all[i], all[j]] = [all[j]!, all[i]!];
    for (const [pos, f] of all.entries()) await tx.update(customFields).set({ position: pos }).where(and(eq(customFields.id, f.id), eq(customFields.organizationId, ctx.orgId)));
  });
}

const YES = ["yes", "y", "true", "1", "on"];
const NO = ["no", "n", "false", "0", "off"];

/**
 * Checks values typed into the form (or an import) against the church's fields and converts them
 * (numbers, yes/no). Blank values are dropped. Unknown keys are ignored.
 */
export function cleanCustomValues(fields: CustomField[], raw: Record<string, string>) {
  const values: CustomValues = {};
  const errors: Record<string, string> = {};
  for (const f of fields) {
    const v = (raw[f.id] ?? "").trim();
    if (!v) continue;
    switch (f.type) {
      case "text":
        if (v.length > 300) errors[f.id] = `${f.label}: keep it under 300 characters`;
        else values[f.id] = v;
        break;
      case "number": {
        const n = Number(v.replace(/,/g, ""));
        if (!Number.isFinite(n)) errors[f.id] = `${f.label}: enter a number`;
        else values[f.id] = n;
        break;
      }
      case "date":
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) errors[f.id] = `${f.label}: enter a date as YYYY-MM-DD`;
        else values[f.id] = v;
        break;
      case "select": {
        const match = f.options.find((o) => o.toLowerCase() === v.toLowerCase());
        if (!match) errors[f.id] = `${f.label}: choose one of ${f.options.join(", ")}`;
        else values[f.id] = match;
        break;
      }
      case "yes_no":
        if (YES.includes(v.toLowerCase())) values[f.id] = true;
        else if (NO.includes(v.toLowerCase())) values[f.id] = false;
        else errors[f.id] = `${f.label}: answer yes or no`;
        break;
    }
  }
  return { values, errors };
}

/**
 * The person's new custom values: the active fields come from the form, and values of hidden
 * fields are kept as they were.
 */
export async function resolveCustomValues(tx: Tx, orgId: string, raw: Record<string, string>, before: CustomValues = {}) {
  const fields = await fieldsIn(tx, orgId, false);
  const { values, errors } = cleanCustomValues(fields, raw);
  const msgs = Object.values(errors);
  if (msgs.length) {
    throw new ValidationError(msgs[0]!, Object.fromEntries(Object.entries(errors).map(([k, m]) => [`custom.${k}`, [m]])));
  }
  const active = new Set(fields.map((f) => f.id));
  const kept = Object.fromEntries(Object.entries(before).filter(([k]) => !active.has(k)));
  return { ...kept, ...values };
}

/** A value as people read it. */
export function formatCustomValue(f: Pick<CustomField, "type">, v: string | number | boolean | undefined | null) {
  if (v === undefined || v === null || v === "") return "";
  if (f.type === "yes_no") return v ? "Yes" : "No";
  if (f.type === "number" && typeof v === "number") return v.toLocaleString("en");
  return String(v);
}

/** How a value goes back into a form input or a CSV cell. */
export function customValueToText(f: Pick<CustomField, "type">, v: string | number | boolean | undefined | null) {
  if (v === undefined || v === null) return "";
  if (f.type === "yes_no") return v ? "yes" : "no";
  return String(v);
}

/** A CSV column name for a field, e.g. "Baptised?" → "baptised". */
export const customColumn = (label: string) =>
  label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || "field";
