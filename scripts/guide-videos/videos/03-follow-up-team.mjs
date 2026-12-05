export const meta = { slug: "follow-up-team", title: "Follow-Up Team", subtitle: "Calling and welcoming the people given to you", as: "ada@gracecity.demo" };

export default async function (d) {
  const { page } = d;
  await d.go("/w/grace-city/follow-up");
  await d.say("This is Follow-Up. As a Follow-Up Team member, you only see the people given to you.", 3400);
  await d.step(1, "Each column is a step of the welcome journey. New people start on the left.", 3200);
  await d.click(page.getByRole("link", { name: "My tasks" }));
  await d.step(2, "My tasks lists who to contact, with the most urgent first.", 3000);
  const complete = page.getByRole("button", { name: "Complete" }).first();
  await d.step(3, "After you call or message someone, press Complete…", 2400);
  await d.click(complete);
  await d.say("…write a short note on how it went…", 1200);
  await d.type(page.getByLabel("How did it go?"), "Lovely chat. She'll come again on Sunday with her sister.");
  await d.say("…and choose when to check in again. KOIN moves them to the next step.", 2400);
  await d.pick(page.getByLabel("Schedule the next check-in"), "7");
  await d.click(page.getByRole("button", { name: "Complete follow-up" }), 1600);
  await d.click(page.getByRole("link", { name: "Journey" }));
  const card = page.locator('a[href*="/people/"]').first();
  await d.step(4, "Open a person to see everything about them: their journey, tasks and messages.", 2800);
  await d.click(card, 1500);
  await d.scroll(500);
  await d.step(5, "Send them a WhatsApp message right from their profile. {{first_name}} fills in their name.", 3600);
  await d.scroll(-500);
  await d.say("That's it: contact your people, record how it went, and nobody slips through.", 3200);
}
