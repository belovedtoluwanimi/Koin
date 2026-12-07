import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { db, login, PASSWORD } from "./helpers";

const stamp = () => Date.now().toString().slice(-6);

// These tests sign the demo admin in repeatedly; don't let them use up the
// per-email login rate limit that the specs after them also rely on.
test.afterAll(async () => {
  await db((sql) => sql`delete from rate_limits where key like 'login:%'`);
});

test("a rejected form keeps what was typed; editing a profile saves and closes", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  await page.goto("/w/grace-city/people");
  await page.getByRole("button", { name: "Add person" }).first().click();
  const dialog = page.getByRole("dialog");
  const first = `Keep${stamp()}`;
  await dialog.getByLabel("First name").fill(first);
  await dialog.getByLabel("Last name").fill("Typing");
  await dialog.getByLabel("Email").fill("not-an-email");
  await dialog.getByRole("button", { name: "Add person" }).click();
  await expect(dialog.getByRole("alert")).toContainText("valid email");
  // Nothing the person typed is lost — fix the one field and carry on.
  await expect(dialog.getByLabel("First name")).toHaveValue(first);
  await expect(dialog.getByLabel("Last name")).toHaveValue("Typing");
  await dialog.getByLabel("Email").fill(`${first.toLowerCase()}@example.com`);
  await dialog.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByRole("heading", { name: `${first} Typing` })).toBeVisible();

  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("dialog").getByLabel("Last name").fill("Edited");
  await page.getByRole("dialog").getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Profile saved." })).toBeVisible();
  await expect(page.getByRole("heading", { name: `${first} Edited` })).toBeVisible();

  // Recording the same service twice doesn't double-count.
  for (const expected of ["Attendance recorded.", "Already recorded for that day."]) {
    await page.getByRole("button", { name: "Record attendance" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Record attendance" }).click();
    await expect(page.getByRole("dialog").getByRole("status")).toHaveText(expected);
    await page.keyboard.press("Escape");
  }
  const [{ n }] = await db((sql) => sql`select count(*)::int as n from attendance a join people p on p.id = a.person_id where p.first_name = ${first}`);
  expect(n).toBe(1);
});

test("a KOIN people export imports back cleanly (phones and visit dates included)", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  const first = `Round${stamp()}`;
  const download = page.waitForEvent("download");
  await page.goto("/w/grace-city/people");
  await page.getByRole("link", { name: "Export" }).click();
  const exported = await readFile((await (await download).path())!, "utf8");
  const header = exported.split("\n")[0]!;
  expect(header).toContain("first_visit");
  // Re-use the export's own format for a new person, with the apostrophe-guarded phone the export writes.
  const phone = `+23480${Date.now().toString().slice(-8)}`;
  const values: Record<string, string> = {
    first_name: first,
    last_name: "Trip",
    email: `${first.toLowerCase()}@example.com`,
    phone: `'${phone}`,
    status: "member",
    date_of_birth: "--04-02",
    marital_status: "married",
    wedding_anniversary: "2015-12-19",
    city: "Ikeja",
    first_visit: "2024-01-07",
    joined: "2024-06-30",
    sunday_school_class: "Couples Class",
    house_fellowship: "Ikeja Home Cell",
    tags: "choir",
  };
  const csv = `${header}\n${header.split(",").map((h) => values[h] ?? "").join(",")}`;

  await page.goto("/w/grace-city/people/import");
  await page.locator('input[type="file"]').setInputFiles({ name: "export.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.getByRole("button", { name: "Preview import" }).click();
  await expect(page.getByText("1 ready to import")).toBeVisible();
  await page.getByRole("button", { name: "Import 1 person" }).click();
  await expect(page.getByText("Imported 1 person.")).toBeVisible();
  await expect(page.getByRole("link", { name: "View people" })).toBeVisible();

  const [p] = await db(
    (sql) => sql`select p.phone, p.first_visit_at::text as fv, p.joined_at::text as j, p.date_of_birth::text as dob, p.marital_status as ms,
      (select string_agg(g.name, ',' order by g.name) from group_members gm join groups g on g.id = gm.group_id where gm.person_id = p.id) as grps
      from people p where p.first_name = ${first}`,
  );
  expect(p).toMatchObject({ phone, fv: "2024-01-07", j: "2024-06-30", dob: "0004-04-02", ms: "married", grps: "Couples Class,Ikeja Home Cell" });
  // …and the export writes the placement back out.
  const again = page.waitForEvent("download");
  await page.goto("/w/grace-city/people");
  await page.getByRole("link", { name: "Export" }).click();
  const line = (await readFile((await (await again).path())!, "utf8")).split("\n").find((l) => l.startsWith(`${first},`))!;
  expect(line).toContain("--04-02");
  expect(line).toContain("Couples Class,Ikeja Home Cell");
});

test("the sample people file imports with every column, placing people in their class and fellowship", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  // Start clean, so the sample's people aren't seen as duplicates from an earlier run.
  const sampleRows = (await readFile("public/samples/koin-people-import.csv", "utf8")).trim().split("\n").slice(1);
  const sampleEmails = sampleRows.map((l) => l.split(",")[3]!).filter(Boolean);
  const samplePhones = sampleRows.map((l) => l.split(",")[4]!).filter(Boolean);
  await db((sql) => sql`delete from people where organization_id = (select id from organizations where slug = 'grace-city') and (email in ${sql(sampleEmails)} or phone in ${sql(samplePhones)})`);
  await page.goto("/w/grace-city/people/import");
  const sample = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download a sample file" }).click();
  const file = (await (await sample).path())!;
  await page.locator('input[type="file"]').setInputFiles(file);
  await page.getByRole("button", { name: "Preview import" }).click();
  await expect(page.getByText("24 ready to import")).toBeVisible();
  await expect(page.getByText("into Couples Class and Lekki Phase 1 Cell").first()).toBeVisible();
  await page.getByRole("button", { name: "Import 24 people" }).click();
  await expect(page.getByText("Imported 24 people.")).toBeVisible();
  const [ada] = await db(
    (sql) => sql`select p.preferred_name, p.gender, p.whatsapp_opt_in, p.wedding_anniversary::text as wa, p.address, p.ministries, p.notes, p.faith_decision_at::text as fd,
      (select count(*)::int from group_members gm where gm.person_id = p.id) as groups
      from people p join organizations o on o.id = p.organization_id where o.slug = 'grace-city' and p.email = 'adaeze.okonkwo@example.com'`,
  );
  expect(ada).toMatchObject({ preferred_name: "Ada", gender: "female", whatsapp_opt_in: true, wa: "2014-11-22", address: "14 Admiralty Way, Lekki Phase 1", ministries: ["Choir", "Welfare"], notes: "Leads the alto section", fd: "2019-04-07", groups: 2 });
});

test("class times are entered and shown in the church's time zone", async ({ page }) => {
  await db((sql) => sql`update organizations set timezone = 'America/New_York' where slug = 'grace-city'`);
  const title = `Evening class ${stamp()}`;
  try {
    await login(page, "admin@gracecity.demo");
    await page.goto("/w/grace-city/discipleship");
    await page.locator('a[href^="/w/grace-city/discipleship/"]').filter({ hasNotText: /new/i }).first().click();
    await page.getByRole("button", { name: "Schedule class" }).click();
    await page.getByRole("dialog").getByLabel("Class title").fill(title);
    await page.getByRole("dialog").getByLabel("When").fill("2027-01-14T18:30");
    await page.getByRole("dialog").getByRole("button", { name: "Schedule class" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Class scheduled." }).first()).toBeVisible();
    await page.keyboard.press("Escape");
    // 18:30 in New York is 23:30 UTC — and it reads 18:30 back.
    const [s] = await db((sql) => sql`select starts_at from discipleship_sessions where title = ${title}`);
    expect((s!.starts_at as Date).toISOString()).toBe("2027-01-14T23:30:00.000Z");
    await expect(page.getByText(title).locator("xpath=..")).toContainText("18:30");
  } finally {
    await db((sql) => sql`update organizations set timezone = 'Africa/Lagos' where slug = 'grace-city'`);
    // The pathway lists ten upcoming classes; don't let old runs crowd this one out.
    await db((sql) => sql`delete from discipleship_sessions where title like 'Evening class %'`);
  }
});

test("invitations: the wrong account can switch, joining confirms the email, and reuse is explained", async ({ page, browser }) => {
  await login(page, "admin@gracecity.demo");
  const email = `joiner${stamp()}@example.com`;
  await page.goto("/w/grace-city/admin/team");
  // The button only works once the page has hydrated; retry the click until the dialog opens.
  await expect(async () => {
    await page.getByRole("button", { name: "Invite someone" }).click();
    await expect(page.getByRole("dialog").getByLabel("Email address")).toBeVisible({ timeout: 2000 });
  }).toPass();
  await page.getByRole("dialog").getByLabel("Email address").fill(email);
  await page.getByRole("dialog").getByRole("button", { name: "Send invitation" }).click();
  const link = await page.getByRole("textbox", { name: "Invitation link" }).inputValue();
  const path = new URL(link).pathname;

  // Signed in as someone else: one click to switch accounts and come back.
  const other = await browser.newContext();
  const o = await other.newPage();
  await login(o, "tolu@gracecity.demo");
  await o.goto(path);
  await o.getByRole("button", { name: "Sign out and switch account" }).click();
  await expect(o).toHaveURL(new RegExp(`/login\\?next=${path.replace(/\//g, "\\/")}`));
  await o.goto(`/signup?next=${path}&email=${encodeURIComponent(email)}`);
  await o.getByLabel(/name/i).first().fill("Joy Joiner");
  await o.getByLabel("Password").fill(PASSWORD);
  await o.getByRole("button", { name: /create/i }).click();
  await expect(o).toHaveURL(new RegExp(path));
  await o.getByRole("button", { name: "Accept and continue" }).click();
  await expect(o).toHaveURL(/\/w\/grace-city$/);
  await expect(o.getByText("Please confirm your email address")).toHaveCount(0);

  // Using the link again explains why it doesn't work.
  await o.goto(path);
  await expect(o.getByRole("heading", { name: "This invitation isn't valid" })).toBeVisible();
  await other.close();
});

test("ticking a pathway step confirms on desktop, and completing it celebrates", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  await page.goto("/w/grace-city/discipleship/new");
  await page.getByLabel("Pathway name").fill(`Short path ${stamp()}`);
  await page.getByLabel("Step 1 title").fill("Only step");
  await page.getByRole("button", { name: "Remove step" }).nth(2).click();
  await page.getByRole("button", { name: "Remove step" }).nth(1).click();
  await page.getByRole("button", { name: "Create pathway" }).click();
  await page.getByRole("button", { name: "Enrol people" }).click();
  await page.getByRole("dialog").getByRole("combobox").first().fill("Sarah");
  await page.getByRole("listbox").getByRole("option").first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Enrol" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Enrolled 1 person." }).first()).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Only step: not completed" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Pathway completed" })).toBeVisible();
});

test("journey stages can be added and saved twice without duplicating", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  await page.goto("/w/grace-city/admin/organization");
  const before = (await db((sql) => sql`select count(*)::int as n from follow_up_stages s join organizations o on o.id = s.organization_id where o.slug = 'grace-city'`))[0]!.n;
  const name = `Extra ${stamp()}`;
  await page.getByRole("button", { name: "Add stage" }).click();
  const inputs = page.getByRole("textbox", { name: /^Stage \d+ name$/ });
  await inputs.last().fill(name);
  // Keep the real final stage last.
  await page.getByRole("button", { name: "Move up" }).last().click();
  await page.getByRole("button", { name: "Save journey" }).click();
  await expect(page.getByText("Journey stages saved.")).toBeVisible();
  await page.getByRole("button", { name: "Save journey" }).click();
  await expect(page.getByText("Journey stages saved.")).toBeVisible();
  const after = await db(
    (sql) => sql`select s.id, s.name from follow_up_stages s join organizations o on o.id = s.organization_id where o.slug = 'grace-city'`,
  );
  expect(after.length).toBe(before + 1);
  // Tidy up so other tests see the seeded journey.
  await db((sql) => sql`delete from follow_up_stages where name = ${name}`);
});

test("a care assignment's notification email is processed right away, not at the next daily cron", async ({ page }) => {
  const [david] = await db(
    (sql) => sql`select u.id, u.name, o.id as org from users u, organizations o where u.email = 'david@gracecity.demo' and o.slug = 'grace-city'`,
  );
  await db(
    (sql) => sql`insert into notification_preferences (organization_id, user_id, type, in_app, email) values (${david!.org}, ${david!.id}, 'care.assigned', true, true)
      on conflict (organization_id, user_id, type) do update set email = true`,
  );
  const since = new Date();
  await login(page, "admin@gracecity.demo");
  await page.goto("/w/grace-city/care/new");
  await page.getByLabel("Who is this for?").fill("Sarah");
  await page.getByRole("listbox").getByRole("option").first().click();
  await page.getByLabel("What's going on?").fill(`Hospital visit ${stamp()}`);
  await page.getByLabel("Assign to").selectOption({ label: david!.name as string });
  await page.getByRole("button", { name: "Open care case" }).click();
  await expect(page).toHaveURL(/\/care\/[0-9a-f-]{36}$/);
  await expect
    .poll(
      async () =>
        (
          await db(
            (sql) =>
              sql`select status from scheduled_jobs where kind = 'notification_email' and payload->>'userId' = ${david!.id} and created_at >= ${since} order by created_at desc limit 1`,
          )
        )[0]?.status,
      { timeout: 20_000 },
    )
    .toBe("done");
});
