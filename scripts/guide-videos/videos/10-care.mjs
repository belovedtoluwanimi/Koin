export const meta = { slug: "care", title: "Care Team", subtitle: "Walking with people through difficult seasons", as: "david@gracecity.demo" };

export default async function (d) {
  const { page } = d;
  await d.go("/w/grace-city/care");
  await d.say("Care keeps track of people going through hard times, confidentially.", 3000);
  await d.step(1, "Open care case: who it's for, a short summary, category, priority and who's helping.", 3200);
  await d.click(page.getByRole("link", { name: "Open care case" }).or(page.getByRole("button", { name: "Open care case" })).first());
  await d.type(page.getByRole("combobox").first(), "Gra");
  await d.pause(1200);
  await page.getByRole("option").first().click().catch(() => {});
  await d.pause(600);
  await d.type(page.getByLabel("What's going on?"), "Lost her job last month; needs encouragement and support.");
  await d.pick(page.getByLabel("Category"), { label: "Financial" });
  await d.step(2, "The first note is private by default: only those allowed to read pastoral notes see it.", 3600);
  await d.go("/w/grace-city/care");
  await d.click(page.locator('a[href*="/care/"]').filter({ hasNot: page.getByText("Open care case") }).nth(1), 1500);
  await d.step(3, "On a case: add updates, assign, escalate if it's serious, and resolve when it's done.", 3800);
  await d.scroll(500);
  await d.say("Care Team members see only the cases given to them.", 2800);
}
