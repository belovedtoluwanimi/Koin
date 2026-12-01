import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { PermissionKey } from "@/lib/permissions";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { activities, users } from "@/server/db/schema";

export type ActivityInput = {
  personId?: string | null;
  type: string;
  summary: string;
  /** Permission required to see this entry on timelines. */
  permission: PermissionKey;
  resourceType?: string;
  resourceId?: string;
  occurredAt?: Date;
};

export async function recordActivity(tx: Tx, ctx: Pick<Ctx, "orgId" | "userId">, a: ActivityInput) {
  await tx.insert(activities).values({
    organizationId: ctx.orgId,
    actorId: ctx.userId,
    personId: a.personId ?? null,
    type: a.type,
    summary: a.summary,
    permission: a.permission,
    resourceType: a.resourceType,
    resourceId: a.resourceId,
    occurredAt: a.occurredAt ?? new Date(),
  });
}

/** Timeline entries the viewer is allowed to see. Filtering happens in SQL, not the UI. */
export async function listActivities(ctx: Ctx, opts: { personId?: string; limit?: number; permissions: ReadonlySet<PermissionKey> }) {
  const allowed = [...opts.permissions];
  if (allowed.length === 0) return [];
  return ctx.run((tx) =>
    tx
      .select({
        id: activities.id,
        type: activities.type,
        summary: activities.summary,
        occurredAt: activities.occurredAt,
        personId: activities.personId,
        resourceType: activities.resourceType,
        resourceId: activities.resourceId,
        actorName: users.name,
      })
      .from(activities)
      .leftJoin(users, eq(users.id, activities.actorId))
      .where(
        and(
          eq(activities.organizationId, ctx.orgId),
          opts.personId ? eq(activities.personId, opts.personId) : undefined,
          inArray(activities.permission, allowed),
        ),
      )
      .orderBy(desc(activities.occurredAt))
      .limit(Math.min(opts.limit ?? 30, 100)),
  );
}
