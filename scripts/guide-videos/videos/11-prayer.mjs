export const meta = { slug: "prayer", title: "Prayer Team", subtitle: "Carrying every request in prayer", as: "ruth@gracecity.demo" };

export default async function (d) {
  const { page } = d;
  await d.go("/w/grace-city/prayer");
  await d.say("Prayer requests from the website, the connect card and the team all arrive here.", 3200);
  await d.step(1, "When you've prayed, press “I prayed”. The person's leaders can see the church is praying.", 3400);
  await d.click(page.getByRole("button", { name: "I prayed" }).first(), 1400);
  await d.step(2, "Use the tabs: Open, Assigned to me, Answered prayers.", 2600);
  await d.click(page.getByRole("link", { name: "Answered prayers" }).or(page.getByRole("tab", { name: "Answered prayers" })).first());
  await d.say("Answered prayers keep the testimonies. Celebrate them together.", 3000);
  await d.click(page.getByRole("link", { name: "Open" }).or(page.getByRole("tab", { name: "Open" })).first());
  await d.step(3, "Add a request someone shares with you in person with New request.", 2800);
  await d.click(page.getByRole("button", { name: "New request" }).or(page.getByRole("link", { name: "New request" })).first());
  await d.type(page.getByRole("dialog").getByLabel("Prayer request", { exact: true }), "Healing for my mother after her surgery.");
  await d.say("Choose who can see it: leaders only, the prayer team, or the church community.", 3400);
  await page.keyboard.press("Escape");
}
