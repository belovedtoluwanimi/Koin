import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("pricing, security, about and contact each end with answers and a way to start", async ({ page }) => {
  for (const [path, faq] of [
    ["/pricing", "Is the Free plan really free?"],
    ["/security", "Can another church see our people?"],
  ] as const) {
    await page.goto(path);
    const q = page.getByText(faq);
    await q.click();
    await expect(page.locator("details[open]")).toHaveCount(1);
    await expect(page.getByRole("link", { name: /Register your church/ }).last()).toBeVisible();
  }
  await page.goto("/about");
  await expect(page.getByRole("heading", { name: /Built for everyone who carries/ })).toBeVisible();
  await expect(page.getByText("The KOIN platform was designed and built by Grove Connect.")).toBeVisible();
});

test("the contact form checks what was typed and never fails silently", async ({ page }) => {
  await page.goto("/contact");
  const form = page.getByTestId("contact-form");
  await form.getByRole("button", { name: "Send message" }).click();
  await expect(form.getByText("Tell us your name").first()).toBeVisible();

  await form.getByLabel("Your name").fill("Ada Obi");
  await form.getByLabel("Email").fill("ada@example.com");
  await form.getByLabel("What is it about?").selectOption("A demo for my church");
  await form.getByLabel("Message").fill("We are a church of about 300 people and would like a demo.");
  await form.getByRole("button", { name: "Send message" }).click();
  // The test server has no support email or mail provider, so it must say so and offer another way.
  await expect(form.getByRole("alert")).toContainText(/can't be sent|couldn't be sent/);
  await expect(form.getByLabel("Message")).toHaveValue(/about 300 people/);
});

test("the dashboard opens in its own tab from the website", async ({ page, context }) => {
  await login(page, "john@gracecity.demo");
  await page.goto("/pricing");
  const link = page.getByRole("banner").getByRole("link", { name: "Go to your dashboard" });
  await expect(link).toHaveAttribute("target", "_blank");
  const [tab] = await Promise.all([context.waitForEvent("page"), link.click()]);
  await expect(tab).toHaveURL(/\/w\/[^/]+/);
  await expect(page).toHaveURL(/\/pricing$/);
  await expect(page.getByRole("link", { name: /Go to your dashboard/ }).last()).toHaveAttribute("target", "_blank");
});
