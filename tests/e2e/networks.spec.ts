import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

/** Branches: Grace City starts a network, Hope Chapel's owner joins by link, and the network sees counts only. */

let plans: { id: string; plan_code: string }[] = [];

async function cleanUp() {
  await db(async (sql) => {
    await sql`update organizations set network_id = null, network_joined_at = null where slug in ('grace-city', 'hope-chapel')`;
    await sql`delete from networks where name like 'E2E Network%'`;
  });
}

// Branches come with Growth and above.
test.beforeAll(async () => {
  await cleanUp();
  plans = await db((sql) => sql`select s.organization_id as id, s.plan_code from subscriptions s join organizations o on o.id = s.organization_id where o.slug in ('grace-city', 'hope-chapel')`);
  await db((sql) => sql`update subscriptions set plan_code = 'growth' where organization_id in ${sql(plans.map((p) => p.id))}`);
});
test.afterAll(async () => {
  await cleanUp();
  for (const p of plans) await db((sql) => sql`update subscriptions set plan_code = ${p.plan_code} where organization_id = ${p.id}`);
});

test("a church starts a network, another joins by link, and the dashboard shows combined numbers", async ({ browser }) => {
  // Grace City's owner starts the network.
  const grace = await browser.newPage();
  await login(grace, "admin@gracecity.demo");
  await grace.goto("/w/grace-city/admin/network");
  await grace.getByLabel("Network name").fill("E2E Network Lagos");
  await grace.getByRole("button", { name: "Start the network" }).click();
  await grace.waitForURL(/\/networks\/e2e-network-lagos/);
  await expect(grace.getByRole("heading", { name: "E2E Network Lagos" })).toBeVisible();
  const link = await grace.getByLabel("Join link", { exact: true }).inputValue();
  const joinPath = new URL(link!.trim()).pathname;

  // Hope Chapel's owner opens the link, sees what will be shared, and agrees.
  const hope = await browser.newPage();
  await login(hope, "admin@hopechapel.demo");
  await hope.goto(joinPath);
  await expect(hope.getByRole("heading", { name: "Join E2E Network Lagos?" })).toBeVisible();
  await expect(hope.getByText("Names, contact details, notes")).toBeVisible();
  await hope.getByRole("button", { name: "Join E2E Network Lagos" }).click();
  await hope.waitForURL(/\/w\/hope-chapel\/admin\/network\?joined=1/);
  await expect(hope.getByTestId("network-card")).toContainText("Part of E2E Network Lagos");
  // Hope's owner isn't a network admin, so the dashboard doesn't exist for them.
  expect((await hope.goto("/networks/e2e-network-lagos"))?.status()).toBe(404);

  // Grace City's owner sees both churches and the totals, and can download them.
  await grace.reload();
  const table = grace.getByTestId("network-table");
  await expect(table).toContainText("Grace City Church");
  await expect(table).toContainText("Hope Chapel");
  await expect(grace.getByTestId("network-total")).toContainText("All churches");
  const csv = await grace.request.get("/networks/e2e-network-lagos/export");
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toMatch(/^Church,City,People/);

  // The network is in the church switcher.
  await grace.goto("/w/grace-city");
  await grace.getByRole("button", { name: /Grace City Church/ }).first().click();
  await expect(grace.getByRole("menuitem", { name: "E2E Network Lagos" })).toBeVisible();
  await grace.keyboard.press("Escape");

  // Hope Chapel leaves; it drops off the dashboard.
  await hope.goto("/w/hope-chapel/admin/network");
  await hope.getByRole("button", { name: "Leave the network" }).click();
  await hope.getByRole("dialog").getByRole("button", { name: "Leave" }).click();
  await expect(hope.getByRole("heading", { name: "Start a network" })).toBeVisible();
  await grace.goto("/networks/e2e-network-lagos");
  await expect(grace.getByTestId("network-table")).not.toContainText("Hope Chapel");
});
