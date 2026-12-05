export const meta = { slug: "attendance", title: "Sunday attendance", subtitle: "Roll-call, headcounts and who's missing", as: "admin@gracecity.demo" };

export default async function (d) {
  const { page } = d;
  await d.go("/w/grace-city/attendance");
  await d.say("Attendance shows how many came each Sunday, and who hasn't been for a while.", 3200);
  await d.step(1, "Add your services once (for example 8am and 10:30am) under Services.", 3000);
  await d.step(2, "On Sunday, tap the service under Take attendance to open the roll-call.", 3000);
  await d.click(page.locator('a[href*="/attendance/"]').first(), 1500);
  await d.step(3, "Type a name or phone number and tap the person to mark them present.", 2600);
  await d.type(page.getByPlaceholder("Type a name or phone number"), "Ad");
  await d.pause(1400);
  await d.step(4, "Or record a headcount: men, women, children and first-timers.", 3000);
  await d.scroll(500);
  await d.pause(1000);
  await d.go("/w/grace-city/attendance");
  await d.click(page.getByRole("link", { name: /Missed recent Sundays/ }).first());
  await d.step(5, "Missed recent Sundays: people who may need a call. Reach out before they drift.", 3600);
}
