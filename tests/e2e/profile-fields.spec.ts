import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

test("profile fields, membership numbers and a photo: set up in settings, filled in on a profile, found from People", async ({ page }) => {
  const stamp = String(Date.now()).slice(-6);
  const label = `Department E2E ${stamp}`;
  const number = `E2E-${stamp}`;
  const [org] = await db((sql) => sql`select o.id, s.membership_prefix, s.membership_next, s.membership_auto from organizations o join organization_settings s on s.organization_id = o.id where o.slug = 'grace-city'`);
  const [person] = await db(
    (sql) => sql`insert into people (organization_id, first_name, last_name, status) values (${org!.id}, 'Fieldy', ${`E2E ${stamp}`}, 'regular') returning id`,
  );
  const personId = person!.id as string;
  try {
    await login(page, "admin@gracecity.demo");

    // Settings: add a choice field.
    await page.goto("/w/grace-city/admin/organization#fields");
    await page.getByRole("button", { name: "Add field" }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByLabel("Field name").fill(label);
    await dialog.getByLabel("Kind of answer").selectOption("select");
    await dialog.getByLabel("Choices").fill("Choir\nMedia\nUshering");
    await dialog.getByRole("button", { name: "Add field" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Profile fields" })).toContainText(label);

    // Membership numbers: the preview follows what you type.
    await page.getByLabel("Prefix").fill("GC-");
    await page.getByLabel("Next number").fill("120");
    await expect(page.getByText("The next member gets GC-0120.")).toBeVisible();

    // The profile: fill in the field and a membership number.
    await page.goto(`/w/grace-city/people/${personId}`);
    await page.getByRole("button", { name: "Edit" }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByLabel(label).selectOption("Media");
    await dialog.getByLabel("Membership number").fill(number);
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(number)).toBeVisible();
    await expect(page.getByText("Media", { exact: true })).toBeVisible();

    // A photo, shrunk in the browser and shown on the profile.
    await page.getByRole("button", { name: "Add photo" }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByLabel("Photo").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: PNG });
    await dialog.getByRole("button", { name: "Save photo" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Photo saved." })).toBeVisible();
    await expect(page.getByRole("button", { name: "Change photo" }).locator("img")).toHaveAttribute("src", /^\/api\/files\//);

    // People: search by the number, and filter by the field.
    await page.goto(`/w/grace-city/people?q=${number}`);
    await expect(page.getByRole("link", { name: new RegExp(`Fieldy E2E ${stamp}`) }).first()).toBeVisible();
    const [field] = await db((sql) => sql`select id from custom_fields where label = ${label}`);
    await page.goto(`/w/grace-city/people?field=${field!.id}&value=Media`);
    await expect(page.getByText(/^1 person matches$/)).toBeVisible();
    await expect(page.getByRole("combobox", { name: label })).toHaveValue("Media");
  } finally {
    await db((sql) => sql`delete from files where id in (select photo_file_id from people where id = ${personId})`);
    await db((sql) => sql`delete from people where id = ${personId}`);
    await db((sql) => sql`delete from custom_fields where label like 'Department E2E %'`);
    await db((sql) => sql`update organization_settings set membership_prefix = ${org!.membership_prefix}, membership_next = ${org!.membership_next}, membership_auto = ${org!.membership_auto} where organization_id = ${org!.id}`);
  }
});
