export const meta = { slug: "class-leader", title: "Teachers and fellowship leaders", subtitle: "Your class or fellowship, attendance and messages", as: "grace@gracecity.demo" };

export default async function (d) {
  const { page } = d;
  await d.go("/w/grace-city/groups");
  await d.say("Teachers and leaders see only the classes and fellowships they lead.", 3000);
  await d.click(page.getByRole("link", { name: /Young Adults Class/ }).first(), 1200);
  await d.step(1, "Your members, when each was last there, and who may be drifting.", 3200);
  await d.step(2, "After each meeting, press Take attendance and tick who came.", 2600);
  await d.click(page.getByRole("button", { name: "Take attendance" }));
  const boxes = page.getByRole("dialog").locator('input[type="checkbox"]');
  const n = Math.min(await boxes.count(), 5);
  for (let i = 0; i < n; i++) await d.click(boxes.nth(i), 220);
  await d.click(page.getByRole("button", { name: "Save attendance" }), 1800);
  await d.step(3, "Your superintendent or coordinator adds and moves members, so the list stays right.", 3200);
  await d.say("Message your whole class on WhatsApp with the green icon next to each person.", 3200);
}
