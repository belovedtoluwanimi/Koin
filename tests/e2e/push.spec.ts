import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

/**
 * Push notifications UI. Headless Chrome has no real push service, so the
 * browser's subscribe/getSubscription are replaced with a stand-in; everything
 * from the button to KOIN's database is real.
 */
const clearDevices = () =>
  db((sql) => sql`delete from push_subscriptions where user_id = (select id from users where email = 'admin@gracecity.demo')`);

test.beforeEach(async ({ context }) => {
  await clearDevices();
  await context.grantPermissions(["notifications"]);
  await context.addInitScript(() => {
    // Headless Chrome reports "denied" here even when granted (real browsers agree with the permissions API).
    Object.defineProperty(Notification, "permission", { get: () => "granted" });
    Notification.requestPermission = async () => "granted";
    const make = (endpoint: string) => ({
      endpoint,
      toJSON: () => ({ endpoint, keys: { p256dh: "B".repeat(87), auth: "A".repeat(22) } }),
      unsubscribe: async () => (localStorage.removeItem("e2e-push"), true),
    });
    PushManager.prototype.subscribe = async function () {
      const endpoint = `https://fcm.googleapis.com/fcm/send/e2e-${Date.now()}`;
      localStorage.setItem("e2e-push", endpoint);
      return make(endpoint) as unknown as PushSubscription;
    };
    PushManager.prototype.getSubscription = async function () {
      const e = localStorage.getItem("e2e-push");
      return (e ? make(e) : null) as unknown as PushSubscription;
    };
  });
});
// Never leave a fake device behind: other tests' alerts would try to reach it.
test.afterEach(clearDevices);

test("push: the Overview card asks once, Not now hides it, and Account turns it on, lists the device and removes it", async ({ page }) => {
  await login(page, "admin@gracecity.demo");

  // 1. Overview: the card, and "Not now".
  await page.goto("/w/grace-city");
  const card = page.getByRole("region", { name: "Turn on notifications" });
  await expect(card).toContainText("Never miss someone who needs you");
  await card.getByRole("button", { name: "Not now" }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(card).toHaveCount(0);

  // 2. The Notifications page offers it too.
  await page.goto("/w/grace-city/notifications");
  await expect(page.getByText("Get these on your phone or computer")).toBeVisible();

  // 3. Account: turn on for this device.
  await page.goto("/w/grace-city/account#notifications");
  const settings = page.getByTestId("push-settings");
  await expect(settings).toContainText("Off on this device.");
  await settings.getByRole("button", { name: "Turn on for this device" }).click();
  await expect(settings).toContainText("On for this device.");
  await expect(settings.getByRole("button", { name: "Send me a test" })).toBeVisible();
  const [row] = await db((sql) => sql`select label from push_subscriptions where user_id = (select id from users where email = 'admin@gracecity.demo')`);
  expect(row!.label).toMatch(/^Chrome on /);

  // The device is listed, and preferences gain a "Phone & PC" column.
  await page.reload();
  await expect(settings.getByText(/^Chrome on /)).toBeVisible();
  await expect(page.getByRole("switch", { name: "Follow-up assigned to me: Phone & PC" })).toBeVisible();

  // With push on, the Notifications page stops asking.
  await page.goto("/w/grace-city/notifications");
  await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
  await expect(page.getByText("Get these on your phone or computer")).toHaveCount(0);

  // Remove it from the list.
  await page.goto("/w/grace-city/account#notifications");
  await settings.getByRole("button", { name: /^Remove Chrome on / }).click();
  await expect(page.getByText("Device removed.")).toBeVisible();
  const left = await db((sql) => sql`select count(*)::int as n from push_subscriptions where user_id = (select id from users where email = 'admin@gracecity.demo')`);
  expect(left[0]!.n).toBe(0);
});
