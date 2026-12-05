import path from "node:path";
export const meta = { slug: "announcements", title: "Announcements", subtitle: "Tell the team, and send it to members on WhatsApp", as: "admin@gracecity.demo" };

export default async function (d) {
  const { page } = d;
  await d.go("/w/grace-city/announcements");
  await d.say("Announcements reach your whole team in KOIN, and members on WhatsApp if you choose.", 3400);
  await d.click(page.getByRole("link", { name: "New announcement" }));
  await d.step(1, "Write a title and your message. *bold* and _italic_ work, like on WhatsApp.", 2600);
  await d.type(page.getByLabel("Title", { exact: true }), "Thanksgiving Sunday");
  await d.type(page.getByLabel("Message", { exact: true }), "Join us at *9am* this Sunday for a special thanksgiving service. Bring your family!");
  await d.step(2, "Add a picture or flyer. It's sent with the message.", 2200);
  await page.getByLabel("Picture or flyer").setInputFiles(path.resolve("public/marketing/photos/church-greeting.jpg"));
  await d.pause(1500);
  await d.type(page.getByLabel("Button text"), "Get directions");
  await d.type(page.getByLabel("Button link"), "maps.google.com");
  await d.step(3, "Choose who on the team sees it, and mark it important or pin it.", 2800);
  await d.click(page.getByLabel("Mark as important"), 600);
  await d.step(4, "Tick “Also send it to members on WhatsApp” and choose who.", 2600);
  await d.click(page.getByLabel("Also send it to members on WhatsApp"), 1200);
  await d.scroll(400);
  await d.say("Pick members, regulars, a Sunday school class, a house fellowship or a tag. KOIN counts who'll get it.", 4200);
  await d.say("The preview shows exactly how it looks in KOIN and on WhatsApp.", 3000);
  await d.click(page.getByLabel("Also send it to members on WhatsApp"), 600);
  await d.click(page.getByRole("button", { name: "Post announcement" }), 2200);
  await d.step(5, "Everyone it's for is notified. You can see how many have read it.", 3200);
  await d.say("With WhatsApp Business connected, messages go out automatically. Without it, you tap each name to send.", 4200);
}
