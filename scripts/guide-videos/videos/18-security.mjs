export const meta = { slug: "security", title: "Your account and security", subtitle: "Two-step verification, devices and notifications", as: "tolu@gracecity.demo" };

export default async function (d) {
  const { page } = d;
  await d.go("/account/security");
  await d.say("Keep your account safe. Church records are precious and private.", 3000);
  await d.step(1, "Turn on two-step verification with an authenticator app. Save your backup codes.", 3400);
  await d.scroll(500);
  await d.step(2, "See every device you're signed in on, and sign out of any you don't recognise.", 3400);
  await d.go("/w/grace-city/account#notifications");
  await d.pause(800);
  await page.locator("#notifications").scrollIntoViewIfNeeded().catch(() => {});
  await d.step(3, "Choose which notifications you get, in KOIN and by email.", 3200);
  await d.say("Admins can require two-step for everyone in Administration → Security.", 3000);
}
