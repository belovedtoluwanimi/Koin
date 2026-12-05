export const meta = { slug: "events", title: "Events", subtitle: "Registration, check-in and your public events page", as: "admin@gracecity.demo" };

export default async function (d) {
  const { page } = d;
  await d.go("/w/grace-city/events");
  await d.say("Create events people can register for: conferences, picnics, classes.", 3000);
  await d.step(1, "New event: title, times, place and how many places there are.", 2800);
  await d.click(page.getByRole("button", { name: "New event" }).or(page.getByRole("link", { name: "New event" })).first());
  await d.type(page.getByLabel("Title"), "Youth Conference 2027");
  await d.say("“Show on the church's public page” and “Registration is open” let anyone sign up online.", 3600);
  await page.keyboard.press("Escape");
  await d.click(page.locator('a[href*="/events/"]').first(), 1500);
  await d.step(2, "Share the registration link. New people who register start follow-up automatically.", 3400);
  await d.step(3, "On the day, press Check in next to each person as they arrive.", 3000);
  await d.scroll(400);
  await d.pause(1500);
}
