import "server-only";
import { and, desc, eq, lt } from "drizzle-orm";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { auditLogs, users } from "@/server/db/schema";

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

export async function listAuditLog(ctx: Ctx, opts: { before?: Date; limit?: number } = {}) {
  ctx.require("audit.view");
  const limit = Math.min(opts.limit ?? 50, 100);
  return ctx.run((tx) =>
    tx
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        summary: auditLogs.summary,
        resourceType: auditLogs.resourceType,
        createdAt: auditLogs.createdAt,
        ipAddress: auditLogs.ipAddress,
        actorName: users.name,
        actorEmail: users.email,
      })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorId))
      .where(and(eq(auditLogs.organizationId, ctx.orgId), opts.before ? lt(auditLogs.createdAt, opts.before) : undefined))
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit),
  );
}
