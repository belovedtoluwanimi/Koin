import "server-only";
import { and, asc, count, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { householdMembers, households, memberAccounts, memberChangeRequests, people, type MemberChange } from "@/server/db/schema";
import { NotFoundError } from "@/server/errors";
import { audit } from "./audit";
import { notify, teamWithPermission } from "./notifications";
import { displayName } from "./people";

/** Field labels for profile changes asked for in the member app. */
export const CHANGE_LABELS: Record<string, string> = {
  preferredName: "Preferred name",
  phone: "Phone",
  email: "Email",
  address: "Address",
  city: "City",
  householdAddress: "Household address",
  // Only asked for from public forms (connect card, event registration, check-in).
  dateOfBirth: "Birthday",
  gender: "Gender",
  maritalStatus: "Marital status",
  weddingAnniversary: "Wedding anniversary",
  whatsappOptIn: "WhatsApp messages",
};

/** Text fields a public form may suggest for someone already on file. */
const PUBLIC_FIELDS = ["email", "phone", "address", "city", "dateOfBirth", "gender", "maritalStatus", "weddingAnniversary"] as const;
type PublicField = (typeof PUBLIC_FIELDS)[number];

/**
 * A public form (no sign-in) matched someone already on file by phone or email. Anyone can type a
 * phone number, so nothing on their record is changed: details that differ from what we have are
 * queued as a profile change for the team to check, and the people who can approve it are told.
 * Returns how many fields were queued.
 */
export async function queuePublicFormChanges(
  tx: Tx,
  orgId: string,
  person: { id: string; firstName: string; lastName: string; preferredName?: string | null; whatsappOptIn: boolean; whatsappOptOutAt: Date | null } & Record<PublicField, string | null>,
  given: Partial<Record<PublicField, string | null | undefined>> & { whatsappOptIn?: boolean },
  formName: string,
) {
  const changes: MemberChange[] = [];
  for (const field of PUBLIC_FIELDS) {
    const to = given[field]?.trim() || null;
    if (to && to !== (person[field] ?? null)) changes.push({ field, from: person[field] ?? null, to });
  }
  // A STOP reply stands until they reply START, so a form can't switch WhatsApp back on.
  if (given.whatsappOptIn && !person.whatsappOptIn && !person.whatsappOptOutAt) changes.push({ field: "whatsappOptIn", from: "No", to: "Yes" });
  if (!changes.length) return 0;
  const note = `Sent from the ${formName} on your public page by someone who gave this person's phone number or email. We can't be sure it was them, so check with them before approving.`;
  // The same details sent again (e.g. a second submission) don't queue a second request.
  const pending = await tx
    .select({ changes: memberChangeRequests.changes })
    .from(memberChangeRequests)
    .where(and(eq(memberChangeRequests.personId, person.id), eq(memberChangeRequests.organizationId, orgId), eq(memberChangeRequests.status, "pending")));
  const keyOf = (cs: MemberChange[]) => JSON.stringify(cs.map((c) => [c.field, c.from, c.to]));
  if (pending.some((p) => keyOf(p.changes) === keyOf(changes))) return 0;
  await tx.insert(memberChangeRequests).values({ organizationId: orgId, personId: person.id, changes, note });
  for (const userId of await teamWithPermission(tx, orgId, "people.edit")) {
    await notify(tx, orgId, {
      userId,
      type: "member.change",
      title: `New details for ${displayName(person)} to check`,
      body: `From the ${formName}: ${changes.map((c) => CHANGE_LABELS[c.field] ?? c.field).join(", ")}. Approve or turn it down.`,
      href: "/people/changes",
    });
  }
  return changes.length;
}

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
      const personSet: Partial<Record<"preferredName" | PublicField, string | null>> & { whatsappOptIn?: boolean } = {};
      let householdAddress: string | null | undefined;
      for (const c of r.changes) {
        if (c.field === "householdAddress") householdAddress = c.to;
        else if (c.field === "whatsappOptIn") personSet.whatsappOptIn = c.to === "Yes";
        else if (c.field in CHANGE_LABELS) personSet[c.field as Exclude<keyof typeof personSet, "whatsappOptIn">] = c.to;
      }
      if (Object.keys(personSet).length) await tx.update(people).set({ ...personSet, updatedAt: new Date() }).where(and(eq(people.id, r.personId), eq(people.organizationId, ctx.orgId)));
      if (householdAddress !== undefined) {
        const [hm] = await tx.select({ id: householdMembers.householdId }).from(householdMembers).where(eq(householdMembers.personId, r.personId)).limit(1);
        if (hm) await tx.update(households).set({ address: householdAddress, updatedAt: new Date() }).where(eq(households.id, hm.id));
      }
    }
    await audit(tx, ctx, {
      action: approve ? "member.change_approved" : "member.change_rejected",
      summary: `${approve ? "Approved" : "Turned down"} profile changes from ${r.note?.startsWith("Sent from the ") ? "a public form" : "the member app"} (${r.changes.map((c) => CHANGE_LABELS[c.field] ?? c.field).join(", ")})`,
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
