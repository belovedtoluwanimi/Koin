/** Upserts global reference data (permission catalog, plans). Idempotent. */
import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { PERMISSION_GROUPS } from "../src/lib/permissions";
import { PLANS } from "../src/lib/plans";
import { permissions, subscriptionPlans } from "../src/server/db/schema";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function syncReferenceData(db: PostgresJsDatabase<any>) {
  const perms = PERMISSION_GROUPS.flatMap((g) =>
    g.permissions.map((p) => ({
      key: p.key,
      module: g.module,
      label: p.label,
      description: p.description,
      sensitive: "sensitive" in p ? !!p.sensitive : false,
    })),
  );
  await db
    .insert(permissions)
    .values(perms)
    .onConflictDoUpdate({
      target: permissions.key,
      set: { module: sql`excluded.module`, label: sql`excluded.label`, description: sql`excluded.description`, sensitive: sql`excluded.sensitive` },
    });
  await db
    .insert(subscriptionPlans)
    .values(PLANS.map((p, i) => ({ ...p, sortOrder: i })))
    .onConflictDoUpdate({
      target: subscriptionPlans.code,
      set: {
        name: sql`excluded.name`,
        description: sql`excluded.description`,
        currency: sql`excluded.currency`,
        priceMonthlyMinor: sql`excluded.price_monthly_minor`,
        priceYearlyMinor: sql`excluded.price_yearly_minor`,
        limits: sql`excluded.limits`,
        sortOrder: sql`excluded.sort_order`,
      },
    });
}
