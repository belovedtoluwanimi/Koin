export const meta = { slug: "discipleship", title: "Discipleship Leader", subtitle: "Pathways, classes and progress", as: "samuel@gracecity.demo" };

export default async function (d) {
  const { page } = d;
  await d.go("/w/grace-city/discipleship");
  await d.say("Discipleship pathways are the steps you want everyone to take, like Foundations or Baptism class.", 3800);
  await d.step(1, "“May need encouragement” shows who hasn't taken a step in a while.", 3000);
  await d.click(page.locator('a[href*="/discipleship/"]').filter({ hasText: /Next Steps|Foundations|Baptism/ }).first(), 1500);
  await d.step(2, "Enrol people with Enrol people, and give each one a mentor.", 3000);
  await d.step(3, "Tap a step to record it as completed. Progress updates straight away.", 3000);
  await d.scroll(400);
  await d.pause(1200);
  await d.step(4, "Schedule class sets a date, place and leader for the next class.", 3000);
  await d.say("New pathway lets you build your own, step by step, with links and assignments.", 3000);
}
