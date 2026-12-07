import { deflateSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { db, PASSWORD } from "./helpers";

const stamp = () => `${Date.now()}`.slice(-8);

test.beforeEach(async () => {
  await db((sql) => sql`delete from rate_limits where key like 'login:%' or key like 'signup:%' or key like 'create-org%'`);
});

/** A tiny valid PNG (a green square), so the upload is a real image. */
function png(size = 24) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3, Buffer.from([14, 90, 70]))]);
  const raw = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/w\//);
}

test("an admin posts an announcement with a flyer to the team and sends it to members on WhatsApp", async ({ page }) => {
  test.setTimeout(120_000);
  const s = stamp();
  const owner = `annc.${s}@example.test`;
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("Pastor Annc");
  await page.getByLabel("Work email").fill(owner);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Church name").fill(`Annc Chapel ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/setup\?step=3/);
  const slug = page.url().match(/\/w\/([^/?]+)/)![1]!;
  const worker = `ada.${s}@example.test`;
  await db(async (sql) => {
    await sql`update organizations set onboarding_completed_at = now() where slug = ${slug}`;
    await sql`update users set email_verified_at = now() where email = ${owner}`;
    const [{ org }] = await sql`select id as org from organizations where slug = ${slug}`;
    const [{ hash }] = await sql`select password_hash as hash from users where email = ${owner}`;
    const [u] = await sql`insert into users (name, email, password_hash, email_verified_at) values ('Ada Worker', ${worker}, ${hash}, now()) returning id`;
    await sql`insert into organization_memberships (organization_id, user_id, role_id) select ${org}, ${u!.id}, id from roles where organization_id = ${org} and system_key = 'followup_team'`;
    await sql`insert into people (organization_id, first_name, last_name, phone, status, whatsapp_opt_in) values (${org}, 'Ngozi', 'Member', '+2348031110001', 'member', true), (${org}, 'Tunde', 'Regular', '+2348031110002', 'regular', true), (${org}, 'Vic', 'Visitor', '+2348031110003', 'visitor', true)`;
  });

  await page.goto(`/w/${slug}/announcements`);
  await expect(page.getByText("No announcements yet")).toBeVisible();
  await page.getByRole("link", { name: "New announcement" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Thanksgiving Sunday");
  await page.getByLabel("Message", { exact: true }).fill("Join us at *9am* this Sunday.\n\nBring a friend!");
  await page.getByLabel("Picture or flyer").setInputFiles({ name: "flyer.png", mimeType: "image/png", buffer: png() });
  await expect(page.getByRole("img", { name: "Selected picture" })).toBeVisible();
  await page.getByLabel("Button text").fill("Get directions");
  await page.getByLabel("Button link").fill("maps.example.com/church");
  await page.getByLabel("Mark as important").check();
  await page.getByLabel("Also send it to members on WhatsApp").check();
  // Members and regulars by default: 2 people, not the visitor.
  await expect(page.getByTestId("recipients")).toContainText("2 of 2 people have a WhatsApp number");
  await expect(page.getByLabel("Preview").getByText("Thanksgiving Sunday").first()).toBeVisible();
  await page.getByRole("button", { name: "Post and send to members" }).click();

  // No WhatsApp Business: the tap-to-send list, each message carrying the announcement's public link.
  await expect(page).toHaveURL(new RegExp(`/w/${slug}/messages/broadcasts/[0-9a-f-]{36}$`));
  const [a] = await db((sql) => sql`select id, image_file_id from announcements where title = 'Thanksgiving Sunday' and organization_id = (select id from organizations where slug = ${slug})`);
  expect(a!.image_file_id).toBeTruthy();
  const msgs = await db((sql) => sql`select b.body from broadcasts b where b.id = (select broadcast_id from announcements where id = ${a!.id})`);
  expect(msgs[0]!.body).toContain("*Thanksgiving Sunday*");
  expect(msgs[0]!.body).toContain("Get directions: https://maps.example.com/church");
  expect(msgs[0]!.body).toContain(`/c/${slug}/a/${a!.id}`);

  await page.goto(`/w/${slug}/announcements`);
  const card = page.locator(`#a-${a!.id}`);
  await expect(card.getByRole("heading", { name: "Thanksgiving Sunday" })).toBeVisible();
  await expect(card.getByText("Important")).toBeVisible();
  await expect(card.getByRole("img", { name: "Picture for Thanksgiving Sunday" })).toBeVisible();
  await expect(card.getByRole("link", { name: /Get directions/ })).toHaveAttribute("href", "https://maps.example.com/church");
  await expect(card.getByTestId("seen-by")).toHaveText("Seen by 1 of 2");
  await expect(card.getByText(/WhatsApp: 0 of 2 sent/)).toBeVisible();

  // A leaders-only announcement.
  await page.getByRole("link", { name: "New announcement" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Leaders meeting");
  await page.getByLabel("Message", { exact: true }).fill("Leaders, we meet on Thursday.");
  await page.getByLabel("Who on the team should see it?").selectOption("leaders");
  await page.getByRole("button", { name: "Post announcement" }).click();
  await expect(page.getByRole("status")).toContainText("Announcement posted");

  // The public page shows the flyer, and link previews use it.
  await page.context().clearCookies();
  await page.goto(`/c/${slug}/a/${a!.id}`);
  await expect(page.getByRole("heading", { name: "Thanksgiving Sunday" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Picture for Thanksgiving Sunday" })).toBeVisible();
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", new RegExp(`/api/files/${a!.image_file_id}$`));

  // A follow-up team member: notified, unread badge, sees the team announcement but not the leaders-only one, can't post.
  await signIn(page, worker);
  await page.goto(`/w/${slug}/notifications`);
  await expect(page.getByText("Important: Thanksgiving Sunday")).toBeVisible();
  await expect(page.getByRole("link", { name: /Announcements/ }).first()).toContainText("1");
  await page.goto(`/w/${slug}/announcements`);
  await expect(page.getByRole("heading", { name: "Thanksgiving Sunday" })).toBeVisible();
  await expect(page.getByText("Leaders meeting")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "New announcement" })).toHaveCount(0);
  await page.goto(`/w/${slug}/announcements/new`);
  await expect(page.getByText(/You don't have access/)).toBeVisible();
});
