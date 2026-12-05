export const meta = { slug: "giving", title: "Finance", subtitle: "Recording tithes, offerings and gifts", as: "bisi@gracecity.demo" };

export default async function (d) {
  const { page } = d;
  await d.go("/w/grace-city/giving");
  await d.say("Giving records tithes, offerings and gifts. Only Finance and leaders you allow can see it.", 3600);
  await d.step(1, "Record gift: the giver (or leave it empty for anonymous), fund, amount and method.", 3000);
  await d.click(page.getByRole("button", { name: "Record gift" }));
  await d.type(page.getByLabel("Amount"), "25000");
  await d.pause(800);
  await page.keyboard.press("Escape");
  await d.step(2, "Sunday offering records the whole service's totals per fund in one go.", 3000);
  await d.step(3, "Filter by fund, method and dates, then Export for your accountant.", 3000);
  await d.scroll(500);
  await d.pause(1200);
}
