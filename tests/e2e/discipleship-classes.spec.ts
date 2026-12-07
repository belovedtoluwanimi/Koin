import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

const stamp = () => String(Date.now()).slice(-6);

test("a discipleship class: schedule it for a step, mark who came, record the step, edit it and delete it", async ({ page }) => {
  const title = `Class run ${stamp()}`;
  const [pw] = await db(
    (sql) => sql`select pw.id from discipleship_pathways pw join organizations o on o.id = pw.organization_id where o.slug = 'grace-city' and pw.name = 'Foundations'`,
  );
  const pathwayId = pw!.id as string;
  try {
    await login(page, "admin@gracecity.demo");
    await page.goto(`/w/grace-city/discipleship/${pathwayId}`);

    // Schedule, linked to the first step.
    await page.getByRole("button", { name: "Schedule class" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Class title").fill(title);
    await dialog.getByLabel("When").fill("2027-03-10T18:00");
    await dialog.getByLabel("Where").fill("Room 2");
    const firstStep = (await dialog.getByLabel("Covers step").locator("option").nth(1).textContent())!.replace(/^\d+\.\s*/, "");
    await dialog.getByLabel("Covers step").selectOption({ index: 1 });
    await dialog.getByRole("button", { name: "Schedule class" }).click();
    await expect(dialog).toHaveCount(0);

    // Open it from the list.
    await page.getByRole("link", { name: new RegExp(title) }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText(`Covers “${firstStep}”`)).toBeVisible();

    // Mark two people.
    const fresh = page.getByRole("button", { name: /: not marked$/ });
    const names: string[] = [];
    for (let i = 0; i < 2; i++) {
      const b = fresh.first();
      names.push((await b.getAttribute("aria-label"))!.replace(/: not marked$/, ""));
      await b.click();
      await expect(page.getByRole("button", { name: `${names[i]}: present` })).toBeVisible();
    }
    await expect(page.getByText(/^2 of \d+ present$/)).toBeVisible();
    await expect.poll(async () => (await db((sql) => sql`select count(*)::int as n from attendance a join discipleship_sessions s on s.id = a.session_id where s.title = ${title} and a.kind = 'class'`))[0]!.n).toBe(2);

    // Record the step for whoever came without it yet (the seed data has some who already have it).
    const lacking = await db(
      (sql) => sql`select count(*)::int as n from attendance a join discipleship_sessions s on s.id = a.session_id
        join discipleship_participants dp on dp.person_id = a.person_id and dp.pathway_id = s.pathway_id
        where s.title = ${title} and not exists (select 1 from discipleship_progress pr where pr.participant_id = dp.id and pr.step_id = s.step_id)`,
    );
    const n = lacking[0]!.n as number;
    if (n > 0) {
      await page.getByRole("button", { name: `Record “${firstStep}” for ${n} present` }).click();
      await expect(page.getByText(`Recorded “${firstStep}” for ${n} ${n === 1 ? "person" : "people"}.`)).toBeVisible();
      await page.reload();
      await expect(page.getByRole("button", { name: `${names[0]}: present` })).toContainText(`Has “${firstStep}”`);
    }

    // Edit, then delete.
    await page.getByRole("button", { name: "Edit" }).click();
    await page.getByRole("dialog").getByLabel("Class title").fill(`${title} (moved)`);
    await page.getByRole("dialog").getByRole("button", { name: "Save class" }).click();
    await expect(page.getByRole("heading", { name: `${title} (moved)` })).toBeVisible();
    await page.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByRole("dialog")).toContainText("The attendance of 2 people at this class will be removed too.");
    await page.getByRole("dialog").getByRole("button", { name: "Delete class" }).click();
    await expect(page).toHaveURL(new RegExp(`/discipleship/${pathwayId}$`));
    await expect(page.getByRole("link", { name: new RegExp(title) })).toHaveCount(0);
  } finally {
    await db((sql) => sql`delete from discipleship_sessions where title like 'Class run %'`);
  }
});
