export const meta = { slug: "follow-up-leader", title: "Follow-Up Leader", subtitle: "Making sure every new person is welcomed", as: "john@gracecity.demo" };

export default async function (d) {
  const { page } = d;
  await d.go("/w/grace-city/follow-up");
  await d.say("As Follow-Up Leader you see every visitor and new member, and lead the follow-up team.", 3400);
  await d.step(1, "“Your follow-up team” shows how many people each team member is caring for.", 3400);
  await d.step(2, "New visitors and new members are assigned automatically to whoever has the fewest.", 3400);
  await d.step(3, "The journey board shows where everyone is, from New visitor to Member.", 3000);
  await d.scroll(400);
  await d.pause(1200);
  await d.scroll(-400);
  await d.step(4, "Add a visitor yourself, for example from a paper card.", 2400);
  await d.click(page.getByRole("button", { name: /Add visitor/ }).first());
  const dlg = page.getByRole("dialog");
  await d.type(dlg.getByLabel("First name"), "Kemi");
  await d.type(dlg.getByLabel("Last name"), "Adebayo");
  await d.type(dlg.locator('input[name="phone"]'), `0803 ${String(Date.now()).slice(-7)}`);
  await d.say("Leave “Who will follow up?” empty and KOIN picks the right team member.", 3000);
  await d.click(dlg.getByRole("button", { name: /Add visitor/ }), 2000);
  const done = dlg.getByRole("button", { name: "Done" });
  if (await done.isVisible().catch(() => false)) await d.click(done);
  else await page.keyboard.press("Escape");
  await d.click(page.getByRole("link", { name: /^Overdue/ }));
  await d.step(5, "Check Overdue often. Reassign anyone who's been waiting too long.", 3000);
  const reassign = page.getByRole("button", { name: "Reassign" }).first();
  await d.click(reassign);
  await d.say("Choose another team member and press Reassign. They're notified at once.", 3200);
  await page.keyboard.press("Escape");
  await d.say("Every visitor contacted, every new member welcomed. Nobody missed.", 3000);
}
