import { expect, test } from "@playwright/test";
import { db, login, plantToken } from "./helpers";

test.describe("authentication", () => {
  const email = `pastor.e2e.${Date.now()}@example.test`;
  const password = "Grace-and-peace-2026";

  test("signup → create church → setup → dashboard → logout → login", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("Your name").fill("Pastor Ada E2E");
    await page.getByLabel("Work email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/onboarding/);
    await page.getByLabel("Church name").fill("E2E Fellowship");
    await page.getByRole("button", { name: "Create workspace" }).click();
    await expect(page).toHaveURL(/\/w\/e2e-fellowship[-\w]*\/setup/);
    // Owners are held in setup until onboarding completes; finishing it lands on the dashboard.
    const slug = page.url().match(/\/w\/([^/]+)\//)![1]!;
    await db((sql) => sql`update organizations set onboarding_completed_at = now() where slug = ${slug}`);
    await page.goto(`/w/${slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Pastor Ada");
    await expect(page.getByText("Please confirm your email address")).toBeVisible();

    await page.getByRole("button", { name: "Account menu" }).first().click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto(`/w/${slug}`);
    await expect(page).toHaveURL(/\/login\?next=/);

    await login(page, email, password);
  });

  test("wrong password is rejected without revealing whether the account exists", async ({ page }) => {
    for (const e of ["admin@gracecity.demo", "nobody@nowhere.test"]) {
      await page.goto("/login");
      await page.getByLabel("Email").fill(e);
      await page.getByLabel("Password").fill("definitely-wrong-1");
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.getByRole("alert").filter({ hasText: "don't match" })).toHaveText("That email and password don't match. Try again or reset your password.");
    }
  });

  test("email verification and password reset with single-use tokens", async ({ page }) => {
    const verify = await plantToken(email, "email_verification");
    await login(page, email, password);
    await page.goto(`/verify-email?token=${verify}`);
    await page.getByRole("button", { name: "Confirm my email" }).click();
    await expect(page).toHaveURL(/verified=1|\/w\//);
    await expect(page.getByText("Please confirm your email address")).toHaveCount(0);

    const reset = await plantToken(email, "password_reset");
    await page.goto(`/reset-password?token=${reset}`);
    await page.getByLabel("New password").fill("A-brand-new-password-9");
    await page.getByRole("button", { name: "Set new password" }).click();
    await expect(page).toHaveURL(/\/w\//);
    // Token cannot be reused.
    await page.goto(`/reset-password?token=${reset}`);
    await page.getByLabel("New password").fill("Another-password-10");
    await page.getByRole("button", { name: "Set new password" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "expired" })).toContainText("expired or was already used");
    // Forgot-password responds identically for unknown emails.
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill("unknown-person@example.test");
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("status")).toContainText("If an account exists");
  });
});
