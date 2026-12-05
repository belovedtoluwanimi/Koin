export const meta = { slug: "messages", title: "Messages and WhatsApp", subtitle: "Templates, broadcasts and WhatsApp Business", as: "admin@gracecity.demo" };

export default async function (d) {
  const { page } = d;
  await d.go("/w/grace-city/messages");
  await d.say("Messages keeps every WhatsApp, SMS and email your team sends, and replies.", 3200);
  await d.click(page.getByRole("link", { name: "Templates" }).first());
  await d.step(1, "Templates save messages you send often. {{first_name}} becomes each person's name.", 3400);
  await d.click(page.getByRole("link", { name: "Broadcasts" }).first());
  await d.step(2, "Broadcasts send one message to many people: members, a class, a fellowship or a tag.", 3400);
  await d.go("/w/grace-city/admin/integrations");
  await d.step(3, "Connect WhatsApp Business in Integrations to send automatically, with pictures.", 3400);
  await d.say("Without it, KOIN opens WhatsApp on your phone with each message ready. Tap send.", 3400);
}
