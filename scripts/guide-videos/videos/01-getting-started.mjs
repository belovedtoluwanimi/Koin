export const meta = { slug: "getting-started", title: "Getting started", subtitle: "A tour of KOIN for the church owner", as: "admin@gracecity.demo" };

export default async function (d) {
  const { page } = d;
  await d.go("/w/grace-city");
  await d.say("Welcome to KOIN. This is the Overview: what needs your attention today.", 3200);
  await d.step(1, "“This week” counts new visitors, follow-ups, prayer, care and more. Tap any of them.", 3400);
  await d.scroll(600);
  await d.step(2, "“Attention needed” lists the people who may need a human touch.", 3200);
  await d.scroll(-600);
  await d.step(3, "The menu on the left shows only what your role allows.", 3000);
  await d.hover(page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name: "People", exact: true }));
  await d.pause(600);
  await d.hover(page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name: "Groups", exact: true }));
  await d.pause(600);
  await d.step(4, "Set up your church under Church settings: profile, logo, follow-up steps and forms.", 3000);
  await d.click(page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name: "Church settings", exact: true }));
  await d.scroll(1400);
  await d.step(5, "Your connect card and prayer form have QR codes. Print them for your welcome desk.", 3600);
  await d.scroll(-1400);
  await d.step(6, "Then invite your team from Team, giving each person the right role.", 2800);
  await d.click(page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name: "Team", exact: true }));
  await d.click(page.getByRole("button", { name: "Invite someone" }));
  await d.type(page.getByLabel("Email address"), "deaconess.joy@example.com");
  await d.pick(page.getByLabel("Role"), { label: "Follow-Up Team" });
  await d.say("Choose a role, then Send invitation. They get an email with a link to join.", 3200);
  await page.keyboard.press("Escape");
  await d.pause(500);
  await d.step(7, "Search anything, anytime: press Ctrl+K (⌘K on Mac).", 1600);
  await page.keyboard.press("Control+k");
  await d.pause(500);
  await page.keyboard.type("Sarah", { delay: 90 });
  await d.pause(2200);
  await page.keyboard.press("Escape");
  await d.say("Next: watch the guide for your role. Every role has its own short video.", 3000);
}
