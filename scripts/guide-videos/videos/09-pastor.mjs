export const meta = { slug: "pastor", title: "Pastors", subtitle: "Seeing the whole church at a glance", as: "david@gracecity.demo" };

export default async function (d) {
  const { page } = d;
  await d.go("/w/grace-city");
  await d.say("As a pastor you see follow-up, care, prayer, discipleship, groups and reports.", 3200);
  await d.scroll(500);
  await d.step(1, "Church at a glance: attendance, the visitor-to-member journey, groups and more.", 3400);
  await d.scroll(600);
  await d.step(2, "Attention needed: people who missed Sundays, overdue follow-ups, urgent care.", 3400);
  await d.scroll(-1100);
  await d.click(page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name: "People", exact: true }));
  await d.step(3, "People: everyone in the church. Filter by visitors, members or “Engagement changed”.", 3200);
  await d.click(page.locator('a[href*="/people/"]').nth(2), 1500);
  await d.step(4, "A profile shows their journey, class and fellowship, household, care, prayer and timeline.", 3800);
  await d.scroll(700);
  await d.pause(1500);
  await d.click(page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name: "Reports", exact: true }));
  await d.step(5, "Reports show the trends: visitors, response rate, attendance, care and prayer.", 3400);
  await d.scroll(700);
  await d.say("Use them in your leaders' meeting to celebrate and to notice who needs care.", 3000);
}
