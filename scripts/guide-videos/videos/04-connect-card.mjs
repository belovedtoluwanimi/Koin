export const meta = { slug: "connect-card", title: "The connect card", subtitle: "What a first-time visitor sees, and what happens next" };

export default async function (d) {
  const { page } = d;
  await d.go("/c/grace-city/connect");
  await d.say("Visitors scan the QR code at church, or tap your link, and fill in this connect card.", 3600);
  await d.type(page.getByLabel("First name"), "Tobi");
  await d.type(page.getByLabel("Last name"), "Ade");
  await d.type(page.getByLabel("Phone (WhatsApp)"), "0803 222 7788");
  await d.step(1, "“A little about you” is optional: birthday (the year is optional), area, and more.", 3000);
  await d.pick(page.getByLabel("Birthday: day"), "14");
  await d.pick(page.getByLabel("Birthday: month"), { label: "March" });
  await d.type(page.getByLabel("Area you live in"), "Lekki");
  await d.scroll(500);
  await d.step(2, "They can also share a prayer request and choose who may see it.", 2800);
  await d.click(page.getByRole("button", { name: "Send my connect card" }), 2200);
  await d.step(3, "Within seconds they're on your follow-up journey, with a follow-up person assigned.", 3600);
  await d.say("The follow-up leaders are notified, and the welcome message goes out if it's switched on.", 3600);
}
