import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

test("a counselling appointment: book it on a care case, see it on the care calendar, move it and cancel it", async ({ page }) => {
  const [c] = await db(
    (sql) => sql`select c.id, c.title from care_cases c join organizations o on o.id = c.organization_id
      where o.slug = 'grace-city' and c.deleted_at is null and c.status <> 'resolved' order by c.created_at limit 1`,
  );
  const caseId = c!.id as string;
  const room = `Room E2E ${String(Date.now()).slice(-6)}`;
  // Dates inside the care calendar's window. Times typed are read in the church's time zone and shown back as typed.
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const label = (d: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  const [d1, d2] = [day(10), day(11)];
  try {
    await login(page, "admin@gracecity.demo");
    await page.goto(`/w/grace-city/care/${caseId}`);

    await page.getByRole("button", { name: "Book appointment" }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByLabel("When").fill(`${d1}T16:00`);
    await dialog.getByLabel("How long").selectOption("45");
    await dialog.getByLabel("Where").fill(room);
    await expect(dialog.getByLabel("Counsellor")).not.toHaveValue("");
    await dialog.getByRole("button", { name: "Book appointment" }).click();
    await expect(dialog).toHaveCount(0);

    const upcoming = page.getByRole("list", { name: "Upcoming appointments" });
    await expect(upcoming).toContainText(`${label(d1)}, 16:00–16:45`);
    await expect(upcoming).toContainText(`In person: ${room}`);

    // On the care calendar.
    await page.goto("/w/grace-city/care?filter=appointments");
    await expect(page.getByRole("link", { name: new RegExp(room) })).toBeVisible();
    await page.getByRole("link", { name: new RegExp(room) }).click();
    await expect(page).toHaveURL(new RegExp(`/care/${caseId}#appointment-`));

    // Move it to a phone call.
    await upcoming.getByRole("button", { name: /^Change the appointment/ }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByLabel("When").fill(`${d2}T09:30`);
    await dialog.getByLabel("Meeting type").selectOption("phone");
    await dialog.getByLabel("Number to call").fill("");
    await dialog.getByRole("button", { name: "Save appointment" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(upcoming).toContainText(`${label(d2)}, 9:30–10:15`);
    await expect(upcoming).toContainText("Phone call");

    await upcoming.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Appointment cancelled." })).toBeVisible();
    await expect(page.getByRole("list", { name: "Earlier appointments" })).toContainText("Cancelled");
  } finally {
    await db((sql) => sql`delete from care_appointments where case_id = ${caseId}`);
  }
});
