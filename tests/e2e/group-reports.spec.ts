import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

test.use({ viewport: { width: 390, height: 844 } });

test("a leader sends the weekly report on a phone; the draft survives a reload; the coordinator sees it", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  const name = `Report Fellowship ${String(Date.now()).slice(-6)}`;
  const visitor = `Visitor${String(Date.now()).slice(-6)}`;
  const { groupId, memberId } = await db(async (sql) => {
    const [org] = await sql`select id from organizations where slug = 'grace-city'`;
    const [me] = await sql`select id from users where email = 'admin@gracecity.demo'`;
    const [g] = await sql`insert into groups (organization_id, name, kind, leader_id, meeting_day) values (${org!.id}, ${name}, 'house_fellowship', ${me!.id}, 'Sunday') returning id`;
    const [p] = await sql`insert into people (organization_id, first_name, last_name, status) values (${org!.id}, 'Member', 'One', 'member') returning id`;
    await sql`insert into group_members (organization_id, group_id, person_id) values (${org!.id}, ${g!.id}, ${p!.id})`;
    return { groupId: g!.id as string, memberId: p!.id as string };
  });

  await page.goto(`/w/grace-city/groups/${groupId}`);
  await page.getByRole("link", { name: "Weekly report" }).click();
  await expect(page.getByRole("heading", { name: "Weekly report" })).toBeVisible();

  // Typed, then the page is reloaded before sending: nothing is lost.
  await page.getByRole("checkbox", { name: "Member One" }).check();
  await page.getByLabel("Prayer points").fill("Travelling mercies");
  await page.reload();
  await expect(page.getByText("We kept what you typed last time.")).toBeVisible();
  await expect(page.getByLabel("Prayer points")).toHaveValue("Travelling mercies");
  await expect(page.getByRole("checkbox", { name: "Member One" })).toBeChecked();

  await page.getByRole("button", { name: "Add a visitor" }).click();
  await page.getByLabel("Visitor 1 name").fill(`${visitor} Guest`);
  await page.getByLabel("Visitor 1 phone").fill("0803 555 7788");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("The visitor is now in follow-up.").first()).toBeVisible();

  const [report] = await db((sql) => sql`select present, prayer_points, visitors from group_reports where group_id = ${groupId}`);
  expect(report).toMatchObject({ present: 1, prayer_points: "Travelling mercies" });
  const [fu] = await db((sql) => sql`select f.id from follow_ups f join people p on p.id = f.person_id where p.first_name = ${visitor}`);
  expect(fu).toBeTruthy();

  // After sending, the draft is gone.
  await page.reload();
  await expect(page.getByText("This report has been sent.")).toBeVisible();

  await page.goto("/w/grace-city/groups/reports");
  await expect(page.getByRole("listitem", { name }).getByText("Reported")).toBeVisible();

  await db(async (sql) => {
    await sql`delete from people where first_name = ${visitor}`;
    await sql`delete from groups where id = ${groupId}`;
    await sql`delete from people where id = ${memberId}`;
  });
});
