import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/server/env";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type DbOrTx = Database | Tx;

const globalForDb = globalThis as unknown as { koinSql?: postgres.Sql; koinDb?: Database };

function create(): Database {
  // The restricted account when set up (see APP_DATABASE_URL), so row-level security applies.
  const url = env().APP_DATABASE_URL || env().DATABASE_URL;
  const client =
    globalForDb.koinSql ??
    postgres(url, {
      max: env().DATABASE_POOL_MAX,
      // Transaction-mode poolers (Neon "-pooler", PgBouncer) do not support prepared statements.
      prepare: !/pooler|pgbouncer/i.test(url),
      onnotice: () => {},
    });
  globalForDb.koinSql = client;
  return drizzle(client, { schema, casing: "snake_case" });
}

/** Raw database handle. Only use directly for GLOBAL tables (users, sessions, organizations...). */
export function db(): Database {
  if (!globalForDb.koinDb) globalForDb.koinDb = create();
  return globalForDb.koinDb;
}

type TenantScope = { orgId: string; tx: Tx };
const scope = new AsyncLocalStorage<TenantScope>();

/**
 * Run `fn` inside a transaction bound to one organization.
 * Sets `koin.org_id` / `koin.user_id` (transaction-local) which the Postgres
 * RLS policies use, so even a query that forgets its `organization_id`
 * filter cannot read or write another church's rows.
 * Nested calls for the same org reuse the open transaction.
 */
export async function runInTenant<T>(orgId: string, userId: string | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const current = scope.getStore();
  if (current) {
    if (current.orgId !== orgId) throw new Error("Cross-tenant nesting is not allowed");
    return fn(current.tx);
  }
  return db().transaction(async (tx) => {
    const [row] = (await tx.execute(
      sql`select set_config('koin.org_id', ${orgId}, true), set_config('koin.user_id', ${userId ?? ""}, true), (select is_demo from organizations where id = ${orgId}::uuid) as demo`,
    )) as unknown as [{ demo: boolean | null }?];
    // The public demo church can be looked at but never changed: Postgres itself refuses any write.
    // (It's built, and rebuilt each night, with runAsSystem.)
    if (row?.demo) await tx.execute(sql`set transaction read only`);
    return scope.run({ orgId, tx }, () => fn(tx));
  });
}

/** True when `e` is Postgres refusing a write in a read-only transaction (the demo church). */
export function isReadOnlyError(e: unknown): boolean {
  for (let x: unknown = e, i = 0; x && i < 4; x = (x as { cause?: unknown }).cause, i++) {
    if ((x as { code?: string }).code === "25006") return true;
  }
  return false;
}

/**
 * Runs `fn` (and everything it awaits) outside any tenant scope. Work deferred
 * from inside a transaction — e.g. an `after()` callback registered there —
 * would otherwise inherit the scope and reuse a transaction that has already
 * committed.
 */
export function outsideTenantScope<T>(fn: () => T): T {
  return scope.exit(fn);
}

/** Scope used to look up the signed-in user's own memberships across organizations. */
export async function runAsUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db().transaction(async (tx) => {
    await tx.execute(sql`select set_config('koin.user_id', ${userId}, true)`);
    return fn(tx);
  });
}

/**
 * Bypass tenant RLS. Reserved for narrowly-scoped system operations:
 * organization creation, invitation acceptance, public files, scheduled jobs
 * and seeding. Every call site must apply its own organization filter.
 */
export async function runAsSystem<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const current = scope.getStore();
  if (current) throw new Error("runAsSystem cannot be nested inside a tenant scope");
  return db().transaction(async (tx) => {
    await tx.execute(sql`select set_config('koin.bypass_rls', 'on', true)`);
    return fn(tx);
  });
}

export { schema };

/**
 * Whether the database itself keeps churches apart for the account the app uses: true when that
 * account is neither a superuser nor allowed to skip row-level security.
 */
export async function databaseLockOn(): Promise<{ on: boolean; role: string }> {
  const rows = await db().execute<{ role: string; bypass: boolean }>(
    sql`select current_user as role, (rolsuper or rolbypassrls) as bypass from pg_roles where rolname = current_user`,
  );
  return { on: rows[0]?.bypass === false, role: rows[0]?.role ?? "unknown" };
}
