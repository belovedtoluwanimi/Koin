import "server-only";
import { and, asc, count, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import { householdMembers, households, memberAccounts, memberChangeRequests, people } from "@/server/db/schema";
import { NotFoundError } from "@/server/errors";
import { audit } from "./audit";
import { displayName } from "./people";

/** Field labels for profile changes asked for in the member app. */
export const CHANGE_LABELS: Record<string, string> = {
  preferredName: "Preferred name",
  phone: "Phone",
  email: "Email",
  address: "Address",
  city: "City",
  householdAddress: "Household address",
};

export async function pendingChangeCount(ctx: Ctx) {
  if (!ctx.can("people.edit")) return 0;
  const [r] = await ctx.run((tx) =>
    tx
      .select({ n: count() })
      .from(memberChangeRequests)
      .where(and(eq(memberChangeRequests.organizationId, ctx.orgId), eq(memberChangeRequests.status, "pending"))),
  );
  return r?.n ?? 0;
}

export async function listChangeRequests(ctx: Ctx) {
  ctx.require("people.edit");
  return ctx.run(async (tx) => {
    const rows = await tx
      .select({ r: memberChangeRequests, firstName: people.firstName, lastName: people.lastName, preferredName: people.preferredName })
      .from(memberChangeRequests)
      .innerJoin(people, eq(people.id, memberChangeRequests.personId))
      .where(and(eq(memberChangeRequests.organizationId, ctx.orgId), eq(memberChangeRequests.status, "pending"), isNull(people.deletedAt)))
      .orderBy(asc(memberChangeRequests.createdAt));
    return rows.map(({ r, ...p }) => ({ ...r, name: displayName(p) }));
  });
}

/** Approves (applies the changes) or turns down a member's request. */
export async function reviewChangeRequest(ctx: Ctx, id: string, approve: boolean) {
  ctx.require("people.edit");
  if (!z.uuid().safeParse(id).success) throw new NotFoundError("We couldn't find that request.");
  return ctx.run(async (tx) => {
    const [r] = await tx
      .update(memberChangeRequests)
      .set({ status: approve ? "approved" : "rejected", reviewedById: ctx.userId, reviewedAt: new Date() })
      .where(and(eq(memberChangeRequests.id, id), eq(memberChangeRequests.organizationId, ctx.orgId), eq(memberChangeRequests.status, "pending")))
      .returning();
    if (!r) throw new NotFoundError("That request has already been dealt with.");
    if (approve) {
      const personSet: Partial<Record<"preferredName" | "phone" | "email" | "address" | "city", string | null>> = {};
      let householdAddress: string | null | undefined;
      for (const c of r.changes) {
        if (c.field === "householdAddress") householdAddress = c.to;
        else if (c.field in CHANGE_LABELS) personSet[c.field as keyof typeof personSet] = c.to;
      }
      if (Object.keys(personSet).length) await tx.update(people).set({ ...personSet, updatedAt: new Date() }).where(and(eq(people.id, r.personId), eq(people.organizationId, ctx.orgId)));
      if (householdAddress !== undefined) {
        const [hm] = await tx.select({ id: householdMembers.householdId }).from(householdMembers).where(eq(householdMembers.personId, r.personId)).limit(1);
        if (hm) await tx.update(households).set({ address: householdAddress, updatedAt: new Date() }).where(eq(households.id, hm.id));
      }
    }
    await audit(tx, ctx, {
      action: approve ? "member.change_approved" : "member.change_rejected",
      summary: `${approve ? "Approved" : "Turned down"} profile changes from the member app (${r.changes.map((c) => CHANGE_LABELS[c.field] ?? c.field).join(", ")})`,
      resourceType: "person",
      resourceId: r.personId,
    });
    return r.personId;
  });
}

/** When this person last signed in to the member app, for their profile. */
export async function memberAppLastLogin(ctx: Ctx, personId: string) {
  const [a] = await ctx.run((tx) =>
    tx.select({ lastLoginAt: memberAccounts.lastLoginAt }).from(memberAccounts).where(and(eq(memberAccounts.personId, personId), eq(memberAccounts.organizationId, ctx.orgId))).limit(1),
  );
  return a?.lastLoginAt ?? null;
}
