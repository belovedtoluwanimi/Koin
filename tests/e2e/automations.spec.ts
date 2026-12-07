import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

test("an admin builds an automation, switches it on, and retries a failed run", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  const name = `Tag new members ${String(Date.now()).slice(-6)}`;

  await page.goto("/w/grace-city/admin/automations");
  await expect(page.getByRole("heading", { name: "Automations", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "New automation" }).click();

  await page.getByLabel("Name").fill(name);
  await page.getByLabel("This happens").selectOption("became_member");
  await page.getByRole("checkbox", { name: "Member" }).check();
  await page.getByRole("button", { name: "Who matches today?" }).click();
  await expect(page.getByTestId("automation-preview")).toContainText("Nothing is sent");

  await page.getByLabel("Add a step").selectOption("add_tag");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByLabel("Tag", { exact: true }).fill("new-member");
  await page.getByRole("button", { name: "Save automation" }).click();

  await expect(page).toHaveURL(/\/admin\/automations\/[0-9a-f-]+\?created=1/);
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  await expect(page.getByText("Saved. It's switched off until you switch it on.")).toBeVisible();
  await page.getByRole("switch", { name: `${name}: off` }).click();
  await expect(page.getByText("Switched on.")).toBeVisible();

  // A run whose step failed earlier: Retry runs it again.
  const automationId = page.url().split("/automations/")[1]!.split("?")[0]!;
  const personId = await db(async (sql) => {
    const [org] = await sql`select id from organizations where slug = 'grace-city'`;
    const [p] = await sql`insert into people (organization_id, first_name, last_name, status) values (${org!.id}, 'Retry', 'Person', 'member') returning id`;
    const log = [{ index: 0, type: "add_tag", status: "failed", detail: "Something went wrong", at: new Date().toISOString() }];
    await sql`insert into automation_runs (organization_id, automation_id, trigger, event_key, person_id, subject, status, log)
      values (${org!.id}, ${automationId}, 'became_member', ${`member:${p!.id}`}, ${p!.id}, ${sql.json({ personId: p!.id })}, 'failed', ${sql.json(log)})`;
    return p!.id as string;
  });
  await page.reload();
  await expect(page.getByTestId("automation-run").first()).toContainText("Failed");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("Retried. Every step has now worked.")).toBeVisible();
  await expect(page.getByTestId("automation-run").first()).toContainText("Worked");
  const [p] = await db((sql) => sql`select tags from people where id = ${personId}`);
  expect(p!.tags).toContain("new-member");

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page).toHaveURL(/\/admin\/automations$/);
  await expect(page.getByRole("link", { name })).toHaveCount(0);
});
