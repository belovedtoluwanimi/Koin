import { expect, test, type Page } from "@playwright/test";
import { currentStep, totpCode } from "../../src/lib/totp";
import { db } from "./helpers";

const PASSWORD = "Secure-password-2026";
const stamp = () => `${Date.now()}`.slice(-8);

test.beforeEach(async () => {
  await db((sql) => sql`delete from rate_limits where key like 'login:%' or key like 'signup:%' or key like 'create-org%' or key like '2fa%'`);
});

async function newChurch(page: Page, who: string) {
  const email = `${who}.${stamp()}@example.test`;
  await page.goto("/signup");
  await page.getByLabel("Your name").fill(`Pastor ${who}`);
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Church name").fill(`${who} Chapel ${stamp()}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/setup\?step=3/);
  const slug = page.url().match(/\/w\/([^/?]+)/)![1]!;
  await db((sql) => sql`update organizations set onboarding_completed_at = now() where slug = ${slug}`);
  await db((sql) => sql`update users set email_verified_at = now() where email = ${email}`);
  return { email, slug };
}

async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** Turns on two-step verification from the Security page; returns the secret and backup codes. */
async function turnOnTwoStep(page: Page) {
  await page.goto("/account/security");
  await page.getByRole("button", { name: "Set up two-step verification" }).click();
  const secret = (await page.getByTestId("totp-secret").innerText()).replace(/\s/g, "");
  await page.getByLabel("6-digit code").fill(totpCode(secret, currentStep()));
  await page.getByRole("button", { name: "Turn on two-step verification" }).click();
  const codes = (await page.getByTestId("backup-code-list").innerText()).split(/\s+/).filter(Boolean);
  expect(codes).toHaveLength(10);
  await page.getByRole("button", { name: "I've saved my backup codes" }).click();
  await expect(page.getByText(/On since/)).toBeVisible();
  return { secret, codes };
}

test("the password box can show and hide what was typed", async ({ page }) => {
  await page.goto("/login");
  const pw = page.getByLabel("Password");
  await pw.fill("my-secret");
  await expect(pw).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(pw).toHaveAttribute("type", "text");
  await expect(pw).toHaveValue("my-secret");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(pw).toHaveAttribute("type", "password");
});

test("two-step verification: set up with an app, then every sign-in needs a code or a one-time backup code", async ({ page, context }) => {
  test.setTimeout(90_000);
  const { email, slug } = await newChurch(page, "twostep");
  const { secret, codes } = await turnOnTwoStep(page);

  // Password alone is no longer enough.
  await context.clearCookies();
  await signIn(page, email);
  await expect(page).toHaveURL(/\/login\/verify/);
  await page.goto(`/w/${slug}`);
  await expect(page).toHaveURL(/\/login/);

  await signIn(page, email);
  await page.getByLabel("Code").fill("000000");
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page.locator("form").getByRole("alert")).toContainText("didn't work");
  // The next time step is within the allowed drift, and hasn't been used yet.
  await page.getByLabel("Code").fill(totpCode(secret, currentStep() + 1));
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${slug}`));

  // A backup code works once.
  await context.clearCookies();
  await signIn(page, email);
  await page.getByLabel("Code").fill(codes[0]!);
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${slug}`));
  await context.clearCookies();
  await signIn(page, email);
  await page.getByLabel("Code").fill(codes[0]!);
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page.locator("form").getByRole("alert")).toContainText("didn't work");

  // A password reset doesn't skip the code.
  const resetToken = `e2e-reset-${stamp()}`;
  await db(async (sql) => {
    const { createHash } = await import("node:crypto");
    const [u] = await sql`select id from users where email = ${email}`;
    await sql`insert into auth_tokens (user_id, kind, token_hash, expires_at) values (${u!.id}, 'password_reset', ${createHash("sha256").update(resetToken).digest("hex")}, now() + interval '1 hour')`;
  });
  await context.clearCookies();
  await page.goto(`/reset-password?token=${resetToken}`);
  await page.getByLabel(/New password/).fill("Another-password-2026");
  await page.getByRole("button", { name: "Set new password" }).click();
  await expect(page).toHaveURL(/\/login\/verify/);
  await page.getByLabel("Code").fill(codes[1]!);
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page).toHaveURL(/\/w\//);

  // Turning it off needs the password.
  await page.goto("/account/security");
  const off = page.locator("form").filter({ hasText: "Turn off two-step verification" });
  await off.getByLabel("Your password").fill("wrong-password");
  await off.getByRole("button", { name: "Turn off" }).click();
  await expect(off.getByRole("alert")).toContainText("isn't right");
  await off.getByLabel("Your password").fill("Another-password-2026");
  await off.getByRole("button", { name: "Turn off" }).click();
  await expect(page.getByText("Off", { exact: true })).toBeVisible();
});

test("signed-in devices can be signed out from another device", async ({ page, browser }) => {
  const { email, slug } = await newChurch(page, "devices");
  const other = await browser.newContext();
  const phone = await other.newPage();
  await signIn(phone, email);
  await expect(phone).toHaveURL(new RegExp(`/w/${slug}`));

  await page.goto("/account/security");
  const devices = page.getByTestId("devices");
  await expect(devices.getByRole("listitem")).toHaveCount(2);
  await expect(devices.getByText("This device")).toHaveCount(1);
  await page.getByRole("button", { name: "Sign out of all other devices" }).click();
  await expect(page.getByText("Signed out of 1 other device.")).toBeVisible();
  await expect(devices.getByRole("listitem")).toHaveCount(1);

  await phone.goto(`/w/${slug}`);
  await expect(phone).toHaveURL(/\/login/);
  await other.close();
});

test("a church can require two-step verification and sign people out after inactivity", async ({ page }) => {
  test.setTimeout(90_000);
  const { email, slug } = await newChurch(page, "policy");

  // The admin can't require it before turning it on for themselves.
  await page.goto(`/w/${slug}/admin/security`);
  await page.getByLabel("Everyone on the team").check();
  await page.getByRole("button", { name: "Save security settings" }).click();
  await expect(page.locator("form").getByRole("alert")).toContainText("Turn on two-step verification for your own account first");

  // A church that requires it sends people without it to set it up.
  await db((sql) => sql`update organization_settings set require_two_factor = 'everyone' where organization_id = (select id from organizations where slug = ${slug})`);
  await page.goto(`/w/${slug}/people`);
  await expect(page).toHaveURL(new RegExp(`/account/security\\?required=${slug}`));
  await expect(page.getByTestId("two-factor-required")).toContainText("requires two-step verification");
  await turnOnTwoStep(page);
  await page.goto(`/w/${slug}/people`);
  await expect(page).toHaveURL(new RegExp(`/w/${slug}/people`));

  // Settings saved through the page, and the team list shows who has it on.
  await page.goto(`/w/${slug}/admin/security`);
  await page.getByLabel("Owners and administrators").check();
  await page.getByLabel(/Sign people out after/).selectOption("30");
  await page.getByRole("button", { name: "Save security settings" }).click();
  await expect(page.getByText("Security settings saved.")).toBeVisible();
  await expect(page.getByTestId("team-security")).toContainText("Two-step on");

  // After 30 minutes without activity, the next visit asks for sign-in again.
  await db((sql) => sql`update sessions set last_seen_at = now() - interval '31 minutes' where user_id = (select id from users where email = ${email})`);
  await page.goto(`/w/${slug}/people`);
  await expect(page).toHaveURL(/\/login\?reason=idle/);
  await expect(page.getByRole("status")).toContainText("hadn't used KOIN for a while");
});
