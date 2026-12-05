export const meta = { slug: "house-fellowship", title: "House Fellowship Coordinator", subtitle: "Fellowships by area, with everyone placed", as: "nkechi@gracecity.demo" };

export default async function (d) {
  const { page } = d;
  await d.go("/w/grace-city/groups");
  await d.say("As Coordinator you oversee every house fellowship and who belongs to each.", 3400);
  await d.step(1, "Give each fellowship its area. KOIN uses it to suggest where people should go.", 3400);
  await d.go("/w/grace-city/groups/placement?missing=house_fellowship");
  await d.step(2, "Placement lists members not in a fellowship yet, with the area they live in.", 3400);
  const place = page.getByRole("button", { name: "Place everyone by area" });
  if (await place.count()) {
    await d.step(3, "Place everyone by area puts each person in the fellowship near their home.", 3000);
    await d.click(place, 2200);
  }
  await d.step(4, "For the rest, choose a fellowship next to their name.", 2600);
  const sel = page.getByTestId("placement-row").first().locator("select").last();
  await d.pick(sel, { index: 1 });
  await d.say("Fellowship leaders then see their members and take attendance at each meeting.", 3200);
}
