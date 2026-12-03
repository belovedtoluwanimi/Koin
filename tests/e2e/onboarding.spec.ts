import { deflateSync, crc32 } from "node:zlib";
import { expect, test } from "@playwright/test";

/** A valid ~3 MB PNG of random pixels — like a phone photo, far over the 1 MB Server Action limit. */
function bigPng(size = 1000) {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 2654435761) >>> 24;
  for (let y = 0; y < size; y++) raw[y * (size * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 0 })), chunk("IEND", Buffer.alloc(0))]);
}

test("register a church end to end: every setup step saves, a big logo uploads, reloads resume and the session sticks", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `wizard.${Date.now()}@example.test`;
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("Pastor Wizard");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill("Wizard-password-2026");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Church name").fill("Wizard Chapel");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/setup\?step=3/);

  // Step 3: church info, then reload — progress must be saved server-side.
  await page.getByLabel(/City/i).fill("Lagos");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/step=4/);
  await page.reload();
  await expect(page).toHaveURL(/step=4/);

  // Step 4: a ~3 MB photo is resized in the browser and uploads fine.
  const png = bigPng();
  expect(png.length).toBeGreaterThan(2_000_000);
  await page.locator("input[type=file]").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
  await expect(page.getByRole("button", { name: "Upload logo" })).toBeEnabled();
  await page.getByRole("button", { name: "Upload logo" }).click();
  await expect(page).toHaveURL(/step=5/);

  for (const [step, button] of [[5, "Continue"], [6, "Continue without inviting"], [7, "Continue"], [8, "Continue"], [9, "Create Foundations pathway"]] as const) {
    await expect(page).toHaveURL(new RegExp(`step=${step}`));
    await page.getByRole("button", { name: button }).click();
  }
  await expect(page).toHaveURL(/step=10/);
  await page.getByRole("button", { name: "Enter your dashboard" }).click();
  await expect(page).toHaveURL(/\/w\/wizard-chapel[-\w]*$/);

  // The session survives reloads and new pages.
  for (const path of ["", "/people", "/admin/organization", "/discipleship"]) {
    const slug = page.url().match(/\/w\/([^/?]+)/)![1];
    await page.goto(`/w/${slug}${path}`);
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`/w/${slug}${path}$`));
  }
  // What the wizard saved is really there.
  await expect(page.getByRole("link", { name: /Foundations/ })).toBeVisible();
  const cookie = (await page.context().cookies()).find((c) => c.name === "koin_session")!;
  expect(cookie.expires * 1000 - Date.now()).toBeGreaterThan(29 * 86400_000);
});

test("the slimmer home page links to the full Features page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "See all features" }).click();
  await expect(page).toHaveURL(/\/features$/);
  await expect(page.getByRole("heading", { name: /Follow every/ })).toBeVisible();
});
