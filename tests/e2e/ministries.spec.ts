import { expect, test, type Page } from "@playwright/test";
import { db, PASSWORD } from "./helpers";

const stamp = () => `${Date.now()}`.slice(-8);

test.beforeEach(async () => {
  await db((sql) => sql`delete from rate_limits where key like 'login:%' or key like 'signup:%' or key like 'create-org%' or key like 'public%'`);
});

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/w\//);
}

/** A new church whose owner is signed in on `page`, plus team members with the given built-in roles. */
async function churchWithTeam(page: Page, roles: Record<string, string>) {
  const s = stamp();
  const email = `owner.${s}@example.test`;
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("Pastor Owner");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Church name").fill(`Ministries Chapel ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/setup\?step=3/);
  const slug = page.url().match(/\/w\/([^/?]+)/)![1]!;
  const people: Record<string, string> = {};
  await db(async (sql) => {
    await sql`update organizations set onboarding_completed_at = now() where slug = ${slug}`;
    await sql`update users set email_verified_at = now() where email = ${email}`;
    const [{ hash }] = await sql`select password_hash as hash from users where email = ${email}`;
    const [{ org }] = await sql`select id as org from organizations where slug = ${slug}`;
    await sql`select set_config('koin.bypass_rls', 'on', false)`;
    for (const [who, roleKey] of Object.entries(roles)) {
      const e = `${who}.${s}@example.test`;
      const [u] = await sql`insert into users (name, email, password_hash, email_verified_at) values (${who[0]!.toUpperCase() + who.slice(1)}, ${e}, ${hash}, now()) returning id`;
      await sql`insert into organization_memberships (organization_id, user_id, role_id) select ${org}, ${u!.id}, id from roles where organization_id = ${org} and system_key = ${roleKey}`;
      people[who] = e;
    }
  });
  return { slug, email, team: people };
}

async function newGroup(page: Page, slug: string, kind: string, name: string, location?: string) {
  await page.goto(`/w/${slug}/groups`);
  await page.getByRole("button", { name: "New group" }).click();
  await page.getByLabel("Type").selectOption({ label: kind });
  await page.getByRole("dialog").locator('input[name="name"]').fill(name);
  if (location) await page.getByRole("dialog").locator('input[name="location"]').fill(location);
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${slug}/groups/[0-9a-f-]{36}$`));
}

test("new members and visitors get a follow-up person automatically; every member is placed in a class and a fellowship", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const { slug, team } = await churchWithTeam(page, { ada: "followup_team", ben: "followup_team", femi: "sunday_school_superintendent" });

  // A new member added by the team goes to a follow-up team member.
  await page.goto(`/w/${slug}/people`);
  await page.getByRole("button", { name: "Add person" }).first().click();
  await page.getByLabel("First name").fill("Chika");
  await page.getByLabel("Last name").fill("Member");
  await page.getByRole("dialog").locator('select[name="status"]').selectOption("member");
  await page.getByRole("button", { name: "Add person" }).last().click();
  await page.waitForURL(new RegExp(`/w/${slug}/people/[0-9a-f-]{36}$`));
  const chikaUrl = page.url();
  await expect(page.getByText("Follow-up person")).toBeVisible();

  // A connect-card visitor goes to whichever team member has fewer people (the other one).
  const [first] = await db((sql) => sql`select u.name from people p join users u on u.id = p.assigned_leader_id where p.first_name = 'Chika' and p.organization_id = (select id from organizations where slug = ${slug})`);
  expect(["Ada", "Ben"]).toContain(first?.name);
  await expect(page.getByText(first!.name, { exact: true }).first()).toBeVisible();
  const guest = await browser.newContext();
  const g = await guest.newPage();
  await g.goto(`/c/${slug}/connect`);
  await g.waitForTimeout(3200);
  await g.getByLabel("First name").fill("Dayo");
  await g.getByLabel("Phone").fill(`+23480${stamp()}`);
  await g.getByLabel("Area you live in").fill("Lekki");
  await g.getByRole("button", { name: "Send my connect card" }).click();
  await expect(g.getByText("Thank you, Dayo.")).toBeVisible();
  await guest.close();
  const [dayo] = await db(
    (sql) => sql`select u.name, p.id from follow_ups f join people p on p.id = f.person_id join users u on u.id = f.assigned_to_id where p.first_name = 'Dayo' and p.organization_id = (select id from organizations where slug = ${slug})`,
  );
  expect(dayo!.name).not.toBe(first!.name);

  // The Follow-Up page shows the team and their load.
  await page.goto(`/w/${slug}/follow-up`);
  await expect(page.getByTestId("followup-team")).toContainText("Ada");
  await expect(page.getByTestId("followup-team")).toContainText("Ben");

  // Set up a Sunday school class and two house fellowships; Dayo becomes a regular in Lekki.
  await newGroup(page, slug, "Sunday school class", "Adults Class");
  await newGroup(page, slug, "House fellowship", "Lekki Fellowship", "Lekki Phase 1");
  await newGroup(page, slug, "House fellowship", "Ikeja Fellowship", "Ikeja");
  await db((sql) => sql`update people set status = 'regular' where id = ${dayo!.id}`);

  await page.goto(`/w/${slug}/groups`);
  await expect(page.getByTestId("unplaced-banner")).toContainText("2 members not in a Sunday school class");
  await page.getByTestId("unplaced-banner").click();
  await expect(page).toHaveURL(/\/groups\/placement\?missing=any/);
  await expect(page.getByTestId("placement-row")).toHaveCount(2);
  await expect(page.getByText("Suggested: Lekki Fellowship")).toBeVisible();

  // Place by area, then put both in the class with the bulk bar.
  await page.getByRole("button", { name: "Place everyone by area" }).click();
  await expect(page.getByLabel("House fellowship for Dayo")).toHaveValue(/[0-9a-f-]{36}/);
  await page.getByLabel("Select everyone").check();
  await page.getByTestId("bulk-bar").getByLabel("Place in").selectOption("sunday_school");
  await page.getByTestId("bulk-bar").getByLabel(/Choose a sunday school class/i).selectOption({ label: "Adults Class" });
  await page.getByRole("button", { name: "Place selected" }).click();
  await expect(page.getByText("Placed 2 people.")).toBeVisible();
  await page.getByLabel("House fellowship for Chika Member").selectOption({ label: "Ikeja Fellowship" });
  await expect(page.getByText("Chika Member placed.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Everyone is placed")).toBeVisible();

  // Moving someone to another fellowship takes them out of the old one.
  await page.goto(chikaUrl);
  await page.getByLabel("House fellowship").selectOption({ label: "Lekki Fellowship" });
  await expect(page.getByText("Placed 1 person.")).toBeVisible();
  const memberships = await db(
    (sql) => sql`select g.name from group_members gm join groups g on g.id = gm.group_id join people p on p.id = gm.person_id where p.first_name = 'Chika' and g.kind = 'house_fellowship' and p.organization_id = (select id from organizations where slug = ${slug})`,
  );
  expect(memberships.map((m) => m.name)).toEqual(["Lekki Fellowship"]);

  // The superintendent runs Sunday school, and only Sunday school.
  await page.context().clearCookies();
  await signIn(page, team.femi!);
  await page.goto(`/w/${slug}/groups`);
  await expect(page.getByRole("heading", { name: "Sunday school" })).toBeVisible();
  await expect(page.getByText("Adults Class")).toBeVisible();
  await expect(page.getByText("Lekki Fellowship")).toHaveCount(0);
  await page.getByRole("button", { name: "New group" }).click();
  await expect(page.getByRole("dialog").getByLabel("Type")).toHaveCount(0); // only one kind available to them
  await page.keyboard.press("Escape");
  await page.goto(`/w/${slug}/groups/placement?missing=all`);
  await expect(page.getByRole("columnheader", { name: "Sunday school class" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "House fellowship" })).toHaveCount(0);

  // A follow-up team member sees only the people assigned to them.
  await page.context().clearCookies();
  await signIn(page, team[dayo!.name.toLowerCase()]!);
  await page.goto(`/w/${slug}/follow-up`);
  await expect(page.getByText("Dayo")).toBeVisible();
  await expect(page.getByTestId("followup-team")).toHaveCount(0);
});
