export const meta = { slug: "sunday-school", title: "Sunday School Superintendent", subtitle: "Classes, teachers, and every member in a class", as: "femi@gracecity.demo" };

export default async function (d) {
  const { page } = d;
  await d.go("/w/grace-city/groups");
  await d.say("As Superintendent you run every Sunday school class: the classes, the teachers and who's in each.", 3800);
  await d.step(1, "Create a class with New group. Choose its teacher and when it meets.", 2600);
  await d.click(page.getByRole("button", { name: "New group" }));
  const dlg = page.getByRole("dialog");
  await d.type(dlg.locator('input[name="name"]'), "Singles Class");
  await d.pick(dlg.locator('select[name="meetingDay"]'), "Sunday");
  await d.pick(dlg.locator('select[name="leaderId"]'), { label: "Grace Owusu" });
  await d.click(dlg.getByRole("button", { name: "Create group" }), 1800);
  await d.step(2, "Now place members. Placement shows everyone who isn't in a class yet.", 2800);
  await d.go("/w/grace-city/groups/placement?missing=sunday_school");
  await d.pause(800);
  await d.step(3, "Choose a class next to a name. It saves straight away.", 2400);
  const first = page.getByTestId("placement-row").first().locator("select").first();
  await d.pick(first, { index: 1 });
  await d.step(4, "Or tick several people and place them all at once.", 2200);
  const boxes = page.getByTestId("placement-row").locator('input[type="checkbox"]');
  for (let i = 1; i <= 3; i++) await d.click(boxes.nth(i), 250);
  await d.pick(page.getByTestId("bulk-bar").getByRole("combobox").last(), { label: "Singles Class" });
  await d.click(page.getByRole("button", { name: "Place selected" }), 1800);
  await d.say("Keep going until the counter says no one is left. Every member, in a class.", 3200);
}
