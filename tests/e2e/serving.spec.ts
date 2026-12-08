import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

test("serving: set up a team, ask someone to serve, they answer from their link, and plan the order of service", async ({ page }) => {
  const [org] = await db((sql) => sql`select id from organizations where slug = 'grace-city'`);
  const stamp = String(Date.now()).slice(-6);
  const team = `E2E Ushers ${stamp}`;
  const [person] = await db(
    (sql) => sql`insert into people (organization_id, first_name, last_name, phone, status) values (${org!.id}, 'Servy', ${`E2E${stamp}`}, '0803 555 6611', 'member') returning id`,
  );
  let serviceDate: { serviceId: string; date: string } | null = null;
  try {
    await login(page, "admin@gracecity.demo");
    await page.goto("/w/grace-city/serving/teams");
    await page.getByRole("button", { name: "New team" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Team name").fill(team);
    await dialog.getByRole("button", { name: "Add team" }).click();
    await expect(dialog).toBeHidden();

    const card = page.getByLabel(team);
    await card.getByLabel("New position").fill("Door greeter");
    await card.getByRole("button", { name: "Add position" }).click();
    await expect(card.getByText("Door greeter")).toBeVisible();
    await card.getByLabel("Add people to the team").fill(`Servy E2E${stamp}`);
    await card.getByRole("listbox").getByRole("option").first().click();
    await card.getByRole("button", { name: "Add to team" }).click();
    await expect(card.getByRole("link", { name: `Servy E2E${stamp}` })).toBeVisible();

    // The rota for the next service.
    await page.getByRole("link", { name: "Rota" }).click();
    const first = page.locator('main a[href^="/w/grace-city/serving/"]:not([href$="/teams"])').first();
    const href = (await first.getAttribute("href"))!;
    const [, , , , serviceId, date] = href.split("/");
    serviceDate = { serviceId: serviceId!, date: date! };
    await first.click();
    const rota = page.getByLabel(team);
    await rota.getByLabel("Who for Door greeter?").selectOption({ label: `Servy E2E${stamp}` });
    await rota.getByRole("button", { name: "Ask" }).click();
    await expect(rota.getByText("Waiting")).toBeVisible();

    // They answer from the link in their message.
    const [a] = await db((sql) => sql`select token from serve_assignments where person_id = ${person!.id}`);
    await page.goto(`/c/grace-city/serve/${a!.token}`);
    await expect(page.getByRole("heading", { name: "Hi Servy, can you serve?" })).toBeVisible();
    await page.getByRole("button", { name: "Yes, I'll serve" }).click();
    await expect(page.getByTestId("serve-status")).toContainText("You said yes");
    await page.getByLabel("Away from").fill("2099-01-10");
    await page.getByLabel("Why").fill("Travelling");
    await page.getByRole("button", { name: "Add dates I'm away" }).click();
    await expect(page.getByText("Travelling")).toBeVisible();

    await page.goto(href);
    await expect(page.getByLabel(team).getByText("Confirmed")).toBeVisible();

    // The order of service.
    await page.getByRole("button", { name: "Add item" }).click();
    await page.getByRole("dialog").getByLabel("Title").fill("Opening worship");
    await page.getByRole("dialog").getByLabel("Minutes").fill("10");
    await page.getByRole("dialog").getByRole("button", { name: "Add item" }).click();
    await expect(page.getByText("Opening worship")).toBeVisible();
    await expect(page.getByText("About 10 minutes in all")).toBeVisible();

    // Their profile shows it all.
    await page.goto(`/w/grace-city/people/${person!.id}`);
    const serving = page.getByLabel("Serving", { exact: true });
    await expect(serving).toContainText(team);
    await expect(serving).toContainText("Door greeter");
    await expect(serving).toContainText("Travelling");
  } finally {
    await db((sql) => sql`delete from serve_teams where organization_id = ${org!.id} and name = ${team}`);
    if (serviceDate) await db((sql) => sql`delete from service_plan_items where service_id = ${serviceDate!.serviceId} and date = ${serviceDate!.date} and title = 'Opening worship'`);
    await db((sql) => sql`delete from people where id = ${person!.id}`);
  }
});
