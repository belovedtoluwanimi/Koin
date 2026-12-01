import { execSync } from "node:child_process";
import postgres from "postgres";

/** Applies migrations to the test database and wipes data before the run. */
export default async function setup() {
  execSync("npx tsx scripts/migrate.ts", { env: { ...process.env, DOTENV_CONFIG_PATH: ".env.test" }, stdio: "inherit" });
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  await sql`truncate table organizations, users, rate_limits restart identity cascade`;
  await sql.end();
}
