import { expect, test, type Browser } from "@playwright/test";
import { db, login } from "./helpers";

/** Tickets: a guest registers and gets a QR ticket, the next joins the waiting list, and the door checks the ticket in. */

const TITLE = "E2E Ticketed Supper";

async function cleanUp() {
  await db((sql) => sql`delete from events where title = ${TITLE}`);
}
test.beforeAll(cleanUp);
test.afterAll(cleanUp);

async function registerAs(browser: Browser, eventId: string, first: string) {
  const ctx = await browser.newContext();
  const g = await ctx.newPage();
  await g.goto(`/c/grace-city/events/${eventId}`);
  await g.waitForTimeout(3200); // the bot guard needs a human-speed submission
  await g.getByLabel("First name").fill(first);
  await g.getByLabel("Phone (WhatsApp)").fill(`080${Date.now().toString().slice(-8)}`);
  return { ctx, g };
}

test("a guest gets a ticket, the next joins the waiting list, and the door checks the ticket in", async ({ page, browser }) => {
  const [ev] = await db(
    (sql) => sql`insert into events (organization_id, title, starts_at, capacity, is_public, registration_open, waitlist)
      select id, ${TITLE}, now() + interval '2 days', 1, true, true, true from organizations where slug = 'grace-city' returning id`,
  );
  const id = ev!.id as string;
  const stamp = Date.now().toString().slice(-5);

  const first = await registerAs(browser, id, `Tola${stamp}`);
  await first.g.getByRole("button", { name: "Register" }).click();
  await expect(first.g.getByText(`You're registered, Tola${stamp}!`)).toBeVisible();
  await first.g.getByRole("link", { name: "See your ticket" }).click();
  await expect(first.g.getByTestId("ticket")).toHaveAttribute("data-status", "registered");
  await expect(first.g.getByRole("img", { name: "Ticket QR code" })).toBeVisible();
  const code = (await first.g.getByTestId("ticket-code").textContent())!.trim();
  expect(code).toMatch(/^[A-Z2-9]{8}$/);
  await first.ctx.close();

  // The event is now full: the next person joins the waiting list.
  const second = await registerAs(browser, id, `Wale${stamp}`);
  await expect(second.g.getByRole("heading", { name: "This event is full" })).toBeVisible();
  await second.g.getByRole("button", { name: "Join the waiting list" }).click();
  await expect(second.g.getByText(`You're on the waiting list, Wale${stamp}.`)).toBeVisible();
  await second.g.getByRole("link", { name: "See your ticket" }).click();
  await expect(second.g.getByTestId("waitlist-position")).toContainText("You're next in line");
  await second.ctx.close();

  // At the door: the team types the code from the ticket.
  await login(page, "admin@gracecity.demo");
  await page.goto(`/w/grace-city/events/${id}`);
  await expect(page.getByText("1 on the waiting list")).toBeVisible();
  await page.getByRole("link", { name: "Check-in" }).click();
  await expect(page.getByRole("heading", { name: "Check-in" })).toBeVisible();
  await page.getByLabel("Ticket code").fill(code.toLowerCase());
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(page.getByTestId("checkin-result")).toContainText(`Welcome, Tola${stamp}`);
  await expect(page.getByTestId("checkin-count")).toContainText("1 of 1");
  // Someone on the waiting list can't be checked in by name yet.
  await page.getByLabel("Find by name").fill(`Wale${stamp}`);
  await expect(page.getByRole("button", { name: `Check in Wale${stamp}` })).toBeDisabled();
});
