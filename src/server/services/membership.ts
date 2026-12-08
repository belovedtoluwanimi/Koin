import "server-only";
import { and, count, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import { files, organizationSettings, people } from "@/server/db/schema";
import { audit } from "./audit";
import { deleteStoredFiles, uploadImage } from "./files";
import { displayName, findPersonOrThrow } from "./people";

/* ─────────────────────────── Membership numbers ─────────────────────────── */

const settingsInput = z.object({
  prefix: z
    .string()
    .trim()
    .max(12, "Keep the prefix under 12 characters")
    .refine((v) => /^[A-Za-z0-9/ -]*$/.test(v), "Use letters, numbers, - or / only"),
  auto: z.boolean(),
  next: z.number().int().min(1, "Start from 1 or more").max(9_999_999),
});

export async function membershipSettings(ctx: Ctx) {
  ctx.require("organization.manage");
  return ctx.run(async (tx) => {
    const [s] = await tx
      .select({ prefix: organizationSettings.membershipPrefix, auto: organizationSettings.membershipAuto, next: organizationSettings.membershipNext })
      .from(organizationSettings)
      .where(eq(organizationSettings.organizationId, ctx.orgId));
    const [u] = await tx
      .select({ n: count() })
      .from(people)
      .where(and(eq(people.organizationId, ctx.orgId), isNull(people.deletedAt), eq(people.status, "member"), isNull(people.membershipNumber)));
    return { prefix: s!.prefix, auto: s!.auto, next: s!.next, unnumbered: u?.n ?? 0 };
  });
}

/** How a number will look, e.g. preview("GCC-", 42) → "GCC-0042". */
export const formatMemberNumber = (prefix: string, n: number) => `${prefix}${String(n).padStart(4, "0")}`;

export async function saveMembershipSettings(ctx: Ctx, raw: z.input<typeof settingsInput>) {
  ctx.require("organization.manage");
  const input = settingsInput.parse(raw);
  await ctx.run(async (tx) => {
    await tx
      .update(organizationSettings)
      .set({ membershipPrefix: input.prefix, membershipAuto: input.auto, membershipNext: input.next })
      .where(eq(organizationSettings.organizationId, ctx.orgId));
    await audit(tx, ctx, {
      action: "settings.updated",
      summary: `Membership numbers: ${input.auto ? "automatic" : "by hand"}, next ${formatMemberNumber(input.prefix, input.next)}`,
      resourceType: "organization",
      resourceId: ctx.orgId,
    });
  });
}

/**
 * Gives a number to every current member who doesn't have one, longest-standing first
 * (by the date they joined, then when they were added to KOIN).
 */
export async function numberCurrentMembers(ctx: Ctx) {
  ctx.require("organization.manage");
  return ctx.run(async (tx) => {
    // One database function walks the members in order (see migration 0025).
    const [r] = await tx.execute<{ n: number }>(sql`select koin_number_members(${ctx.orgId}::uuid) as n`);
    const n = Number(r?.n ?? 0);
    if (n) await audit(tx, ctx, { action: "people.numbered", summary: `Gave membership numbers to ${n} members`, resourceType: "person", metadata: { count: n } });
    return n;
  });
}

/* ─────────────────────────── Photos ─────────────────────────── */

/** Sets (or, with null, removes) a person's photo. The old photo is deleted. */
export async function setPersonPhoto(ctx: Ctx, personId: string, file: File | null) {
  ctx.require("people.edit");
  const removed: (string | null)[] = [];
  const id = await ctx.run(async (tx) => {
    const p = await findPersonOrThrow(tx, ctx.orgId, personId);
    // Photos are private: only signed-in members of this church can load them.
    const id = file ? await uploadImage(ctx, file, { isPublic: false, purpose: `photo of ${displayName(p)}`, tx }) : null;
    await tx.update(people).set({ photoFileId: id }).where(and(eq(people.id, personId), eq(people.organizationId, ctx.orgId)));
    // The old photo goes, unless another record still uses it (a merged duplicate keeps a copy of the link).
    if (p.photoFileId) {
      const gone = await tx
        .delete(files)
        .where(and(eq(files.id, p.photoFileId), eq(files.organizationId, ctx.orgId), sql`not exists (select 1 from people o where o.photo_file_id = ${p.photoFileId} and o.id <> ${personId})`))
        .returning({ storageKey: files.storageKey });
      removed.push(...gone.map((g) => g.storageKey));
    }
    if (!file) await audit(tx, ctx, { action: "person.photo_removed", summary: `Removed the photo of ${displayName(p)}`, resourceType: "person", resourceId: personId });
    return id;
  });
  // Only once the change is saved: then the old photo can go from file storage too.
  await deleteStoredFiles(removed);
  return id;
}
