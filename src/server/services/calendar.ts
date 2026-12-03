import "server-only";
import { eq } from "drizzle-orm";
import { todayIn } from "@/lib/dates";
import type { Tx } from "@/server/db";
import { organizations } from "@/server/db/schema";

/** The church's name, locale details and today's date in its time zone. */
export async function churchCalendar(tx: Tx, orgId: string) {
  const [o] = await tx
    .select({ name: organizations.name, timezone: organizations.timezone, country: organizations.country })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);
  const timezone = o?.timezone ?? "Africa/Lagos";
  return { name: o?.name ?? "", timezone, country: o?.country ?? null, today: todayIn(timezone) };
}
