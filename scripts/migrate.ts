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
  await grantAppRole(client);
  await client.end();
  console.log("Migrations applied; reference data synced.");
}
/**
 * With APP_DATABASE_URL set, the app runs as a restricted account (no BYPASSRLS) so row-level
 * security applies. Give that account the everyday access it needs to every table (including ones
 * this deploy just created), then make sure it can sign in. If it can't, stop the deploy so the
 * version already live keeps running.
 */
async function grantAppRole(owner: postgres.Sql) {
  const appUrl = process.env.APP_DATABASE_URL;
  if (!appUrl) return;
  let role: string;
  try {
    role = decodeURIComponent(new URL(appUrl).username);
  } catch {
    throw new Error("APP_DATABASE_URL isn't a valid connection string.");
  }
  if (!/^[a-z_][a-z0-9_]*$/.test(role)) throw new Error("APP_DATABASE_URL: the account name should be lowercase letters, digits and _ only.");
  const r = owner(role);
  await owner`GRANT USAGE ON SCHEMA public TO ${r}`;
  await owner`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${r}`;
  await owner`GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO ${r}`;
  await owner`GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO ${r}`;

  const app = postgres(appUrl, { max: 1, onnotice: () => {}, prepare: !/pooler|pgbouncer/i.test(appUrl) });
  try {
    const [me] = await app<{ bypass: boolean }[]>`select (rolsuper or rolbypassrls) as bypass from pg_roles where rolname = current_user`;
    await app`select count(*) from permissions`;
    if (me?.bypass) console.warn(`[koin] The app account "${role}" can still skip row-level security; create it without BYPASSRLS.`);
    else console.log(`App account "${role}" is ready; row-level security applies to it.`);
  } catch (e) {
    throw new Error(`The app account in APP_DATABASE_URL couldn't connect or read: ${e instanceof Error ? e.message : String(e)}. Check its name, password and address.`);
  } finally {
    await app.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
