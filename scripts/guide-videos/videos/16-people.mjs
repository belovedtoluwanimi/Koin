export const meta = { slug: "people", title: "People", subtitle: "Adding, importing and caring for everyone", as: "admin@gracecity.demo" };

export default async function (d) {
  const { page } = d;
  await d.go("/w/grace-city/people");
  await d.say("People is your church directory: visitors, regulars, members and inactive.", 3000);
  await d.step(1, "Add person: name, phone, status. Members get a follow-up person automatically.", 2600);
  await d.click(page.getByRole("button", { name: "Add person" }).first());
  const dlg = page.getByRole("dialog");
  await d.type(dlg.getByLabel("First name"), "Chioma");
  await d.type(dlg.getByLabel("Last name"), "Eze");
  await d.pick(dlg.locator('select[name="status"]'), "member");
  await d.click(dlg.getByRole("button", { name: "Add person" }), 2200);
  await d.step(2, "Place them in a Sunday school class and a house fellowship right on their profile.", 3400);
  await d.step(3, "Birthdays can be saved without the year. KOIN reminds you on the day.", 3000);
  await d.go("/w/grace-city/people/import");
  await d.step(4, "Moving from a spreadsheet? Import a CSV file. KOIN previews it and skips duplicates.", 3600);
}
