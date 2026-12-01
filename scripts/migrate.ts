/** Applies pending SQL migrations in ./drizzle. Usage: npm run db:migrate */
import { config } from "dotenv";
config({ path: process.env.DOTENV_CONFIG_PATH ?? ".env" });
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { syncReferenceData } from "./reference-data";

async function main() {
  // Prefer the direct (unpooled) connection for DDL. Vercel's Neon integration
  // provides it as DATABASE_URL_UNPOOLED; otherwise fall back to DATABASE_URL.
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = postgres(url, { max: 1, onnotice: () => {}, prepare: !/pooler|pgbouncer/i.test(url) });
  await client`CREATE EXTENSION IF NOT EXISTS pg_trgm`.catch(() => {});
  await client`CREATE EXTENSION IF NOT EXISTS citext`.catch(() => {});
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  await syncReferenceData(drizzle(client, { casing: "snake_case" }));
  await client.end();
  console.log("Migrations applied; reference data synced.");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
