import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/server/db";
import { RateLimitError } from "@/server/errors";

/**
 * Fixed-window rate limiter backed by Postgres so it works across serverless
 * instances. One atomic upsert per check.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<void> {
  const rows = await db().execute<{ count: number }>(sql`
    insert into rate_limits (key, count, window_start) values (${key}, 1, now())
    on conflict (key) do update set
      count = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds})
                   then 1 else rate_limits.count + 1 end,
      window_start = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds})
                   then now() else rate_limits.window_start end
    returning count`);
  const count = Number(rows[0]?.count ?? 0);
  if (count > limit) throw new RateLimitError();
}

/** Counts an event in a fixed window without refusing anything; returns the count so far. */
export async function countInWindow(key: string, windowSeconds: number): Promise<number> {
  const rows = await db().execute<{ count: number }>(sql`
    insert into rate_limits (key, count, window_start) values (${key}, 1, now())
    on conflict (key) do update set
      count = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds})
                   then 1 else rate_limits.count + 1 end,
      window_start = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds})
                   then now() else rate_limits.window_start end
    returning count`);
  return Number(rows[0]?.count ?? 0);
}
