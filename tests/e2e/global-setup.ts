import { config } from "dotenv";
import postgres from "postgres";

/** Clears rate-limit counters so repeated local runs don't lock out demo users. */
export default async function setup() {
  config({ path: ".env" });
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  await sql`delete from rate_limits`;
  await sql.end();
}
