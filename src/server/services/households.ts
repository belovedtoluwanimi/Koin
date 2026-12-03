import "server-only";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { householdMembers, households, people } from "@/server/db/schema";
import { NotFoundError, ValidationError } from "@/server/errors";
import { recordActivity } from "./activity";
import { findPersonOrThrow } from "./people";

/** Households (families): a person belongs to at most one. Directory permissions apply. */

const uuid = z.uuid();
export const HOUSEHOLD_ROLE = z.enum(["head", "spouse", "child", "other"]);
type Role = z.infer<typeof HOUSEHOLD_ROLE>;

export const householdInput = z.object({
  name: z.string().trim().min(2, "Name the household, e.g. The Adeyemi Family").max(80),
  address: z
    .string()
    .trim()
    .max(300)
    .transform((v) => v || null)
    .nullish(),
  primaryContactId: z.uuid().nullish().or(z.literal("").transform(() => null)),
});

async function loadHousehold(tx: Tx, ctx: Ctx, id: string) {
  if (!uuid.safeParse(id).success) throw new NotFoundError("We couldn't find that household.");
  const [h] = await tx
    .select()
    .from(households)
    .where(and(eq(households.id, id), eq(households.organizationId, ctx.orgId)))
    .limit(1);
  if (!h) throw new NotFoundError("We couldn't find that household.");
  return h;
}

async function members(tx: Tx, householdId: string) {
  return tx
    .select({
      personId: people.id,
      firstName: people.firstName,
      lastName: people.lastName,
      preferredName: people.preferredName,
      status: people.status,
      dateOfBirth: people.dateOfBirth,
      phone: people.phone,
      role: householdMembers.role,
    })
    .from(householdMembers)
    .innerJoin(people, eq(people.id, householdMembers.personId))
    .where(and(eq(householdMembers.householdId, householdId), isNull(people.deletedAt)))
    .orderBy(sql`case ${householdMembers.role} when 'head' then 0 when 'spouse' then 1 when 'child' then 2 else 3 end`, asc(people.dateOfBirth), asc(people.firstName));
}

/** The household a person belongs to, with its members — or null. */
export async function getHouseholdForPerson(ctx: Ctx, personId: string) {
  ctx.require("people.view");
  return ctx.run(async (tx) => {
    await findPersonOrThrow(tx, ctx.orgId, personId);
    const [m] = await tx
      .select({ householdId: householdMembers.householdId })
      .from(householdMembers)
      .where(and(eq(householdMembers.personId, personId), eq(householdMembers.organizationId, ctx.orgId)))
      .limit(1);
    if (!m) return null;
    const h = await loadHousehold(tx, ctx, m.householdId);
    return { ...h, members: await members(tx, h.id) };
  });
}

async function assertNotInHousehold(tx: Tx, ctx: Ctx, personIds: string[], except?: string) {
  if (personIds.length === 0) return;
  const taken = await tx
    .select({ firstName: people.firstName, lastName: people.lastName, household: households.name, householdId: households.id })
    .from(householdMembers)
    .innerJoin(people, eq(people.id, householdMembers.personId))
    .innerJoin(households, eq(households.id, householdMembers.householdId))
    .where(and(eq(householdMembers.organizationId, ctx.orgId), inArray(householdMembers.personId, personIds)));
  const clash = taken.find((t) => t.householdId !== except);
  if (clash) throw new ValidationError(`${`${clash.firstName} ${clash.lastName}`.trim()} already belongs to ${clash.household}. Remove them there first.`);
}

/** Creates a household with the given person as its first member (head by default). */
export async function createHousehold(ctx: Ctx, personId: string, raw: z.input<typeof householdInput>, role: Role = "head") {
  ctx.require("people.edit");
  const input = householdInput.parse(raw);
  return ctx.run(async (tx) => {
    const person = await findPersonOrThrow(tx, ctx.orgId, personId);
    await assertNotInHousehold(tx, ctx, [person.id]);
    const [h] = await tx
      .insert(households)
      .values({
        organizationId: ctx.orgId,
        name: input.name,
        address: input.address ?? person.address ?? null,
        primaryContactId: input.primaryContactId ?? person.id,
      })
      .returning({ id: households.id });
    await tx.insert(householdMembers).values({ organizationId: ctx.orgId, householdId: h!.id, personId: person.id, role: HOUSEHOLD_ROLE.parse(role) });
    await recordActivity(tx, ctx, { personId: person.id, type: "household", summary: `Added to ${input.name}`, permission: "people.view", resourceType: "household", resourceId: h!.id });
    return h!.id;
  });
}

export async function updateHousehold(ctx: Ctx, id: string, raw: z.input<typeof householdInput>) {
  ctx.require("people.edit");
  const input = householdInput.parse(raw);
  await ctx.run(async (tx) => {
    const h = await loadHousehold(tx, ctx, id);
    if (input.primaryContactId) {
      const [m] = await tx
        .select({ personId: householdMembers.personId })
        .from(householdMembers)
        .where(and(eq(householdMembers.householdId, h.id), eq(householdMembers.personId, input.primaryContactId)));
      if (!m) throw new ValidationError("The primary contact must be a member of the household.");
    }
    await tx
      .update(households)
      .set({ name: input.name, address: input.address ?? null, primaryContactId: input.primaryContactId ?? h.primaryContactId })
      .where(and(eq(households.id, h.id), eq(households.organizationId, ctx.orgId)));
  });
}

export async function addHouseholdMembers(ctx: Ctx, householdId: string, personIds: string[], role: Role = "other") {
  ctx.require("people.edit");
  const r = HOUSEHOLD_ROLE.parse(role);
  const ids = [...new Set(personIds)].filter((v) => uuid.safeParse(v).success);
  if (ids.length === 0) throw new ValidationError("Choose someone to add.");
  return ctx.run(async (tx) => {
    const h = await loadHousehold(tx, ctx, householdId);
    const valid = await tx
      .select({ id: people.id })
      .from(people)
      .where(and(eq(people.organizationId, ctx.orgId), inArray(people.id, ids), isNull(people.deletedAt)));
    if (valid.length === 0) throw new NotFoundError("We couldn't find those people.");
    await assertNotInHousehold(tx, ctx, valid.map((v) => v.id), h.id);
    await tx
      .insert(householdMembers)
      .values(valid.map((v) => ({ organizationId: ctx.orgId, householdId: h.id, personId: v.id, role: r })))
      .onConflictDoNothing();
    for (const v of valid) {
      await recordActivity(tx, ctx, { personId: v.id, type: "household", summary: `Added to ${h.name}`, permission: "people.view", resourceType: "household", resourceId: h.id });
    }
    return valid.length;
  });
}

export async function setHouseholdRole(ctx: Ctx, householdId: string, personId: string, role: Role) {
  ctx.require("people.edit");
  const r = HOUSEHOLD_ROLE.parse(role);
  await ctx.run(async (tx) => {
    const h = await loadHousehold(tx, ctx, householdId);
    const res = await tx
      .update(householdMembers)
      .set({ role: r })
      .where(and(eq(householdMembers.householdId, h.id), eq(householdMembers.personId, personId)))
      .returning({ personId: householdMembers.personId });
    if (res.length === 0) throw new NotFoundError("That person isn't in this household.");
  });
}

/** Removes someone from a household; an empty household is deleted. */
export async function removeHouseholdMember(ctx: Ctx, householdId: string, personId: string) {
  ctx.require("people.edit");
  await ctx.run(async (tx) => {
    const h = await loadHousehold(tx, ctx, householdId);
    await tx.delete(householdMembers).where(and(eq(householdMembers.householdId, h.id), eq(householdMembers.personId, personId)));
    const [left] = await tx.select({ n: sql<number>`count(*)::int` }).from(householdMembers).where(eq(householdMembers.householdId, h.id));
    if (!left?.n) await tx.delete(households).where(and(eq(households.id, h.id), eq(households.organizationId, ctx.orgId)));
    else if (h.primaryContactId === personId) await tx.update(households).set({ primaryContactId: null }).where(eq(households.id, h.id));
  });
}
