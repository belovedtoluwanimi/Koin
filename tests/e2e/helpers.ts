import { createHash } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { config } from "dotenv";
import postgres from "postgres";

config({ path: ".env" });
export const PASSWORD = "koin-demo-2026";

export async function login(page: Page, email: string, password = PASSWORD) {
  // The suite signs the demo accounts in far more often than a person would; the real limit stays in force.
  await db((sql) => sql`delete from rate_limits where key = ${`login:email:${email.toLowerCase()}`} or key like ${`login:email-ip:${email.toLowerCase()}:%`} or key like 'login:ip:%'`);
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/w\//);
}

/** Direct DB access for test fixtures (bypasses RLS explicitly; test-only). */
export async function db<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    await sql`select set_config('koin.bypass_rls', 'on', false)`;
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

export async function personId(first: string, last: string, slug = "grace-city") {
  return db(async (sql) => {
    const [r] = await sql`select p.id from people p join organizations o on o.id = p.organization_id where o.slug = ${slug} and p.first_name = ${first} and p.last_name = ${last} limit 1`;
    return r!.id as string;
  });
}

/** Plants a known single-use token for a user (the real flow emails it). */
export async function plantToken(email: string, kind: "password_reset" | "email_verification") {
  const token = `e2e-${kind}-${Date.now()}`;
  await db(async (sql) => {
    const [u] = await sql`select id from users where email = ${email}`;
    await sql`insert into auth_tokens (user_id, kind, token_hash, expires_at) values (${u!.id}, ${kind}::auth_token_kind, ${createHash("sha256").update(token).digest("hex")}, now() + interval '1 hour')`;
  });
  return token;
}

/**
 * Presses "Add person" in the open dialog. Tests that reuse a name or phone
 * number get KOIN's "already in KOIN?" check; this confirms it's a new person.
 */
export async function submitNewPerson(page: Page) {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Add person" }).click();
  const dupes = dialog.getByTestId("possible-duplicates");
  await Promise.race([page.waitForURL(/\/people\/[0-9a-f-]{36}$/), dupes.waitFor()]).catch(() => {});
  if (await dupes.isVisible()) {
    await dialog.getByLabel("This is a different person. Add them anyway.").check();
    await dialog.getByRole("button", { name: "Add person" }).click();
  }
}
