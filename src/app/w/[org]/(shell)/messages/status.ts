import "server-only";
import { and, eq } from "drizzle-orm";
import type { Ctx } from "@/server/authz/context";
import { integrations } from "@/server/db/schema";

/** Whether WhatsApp is connected (status only — never credentials). */
export async function listIntegrationStatus(ctx: Ctx) {
  return ctx.run(async (tx) => {
    const [r] = await tx
      .select({ status: integrations.status })
      .from(integrations)
      .where(and(eq(integrations.organizationId, ctx.orgId), eq(integrations.provider, "whatsapp")));
    return r?.status === "connected";
  });
}
