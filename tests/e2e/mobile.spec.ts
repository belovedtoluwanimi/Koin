import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { login } from "./helpers";

/** Elements poking past the right edge, ignoring intentional horizontal scrollers (boards, tab strips). */
async function offscreen(page: Page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const scroller = (el: Element | null): boolean => {
      for (let e = el?.parentElement; e && e !== document.body; e = e.parentElement) {
        const o = getComputedStyle(e).overflowX;
        if (o === "auto" || o === "scroll") return true;
      }
      return false;
    };
    return [...document.querySelectorAll("main *")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.right > vw + 1 && !scroller(el);
      })
      .slice(0, 3)
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`);
  });
}

const PAGES = ["", "/people", "/follow-up", "/prayer", "/care", "/discipleship", "/groups", "/messages", "/reports", "/admin/team", "/admin/roles", "/admin/organization", "/attendance", "/attendance?view=absent", "/events", "/giving"];

test("mobile: bottom navigation, drawer and no horizontal scroll", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
  for (const p of PAGES) {
    await page.goto(`/w/grace-city${p}`);
    await expect(page.locator("main h1").first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `horizontal overflow on ${p || "/"}`).toBeLessThanOrEqual(1);
    expect(await offscreen(page), `elements past the screen edge on ${p || "/"}`).toEqual([]);
  }
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Groups" }).click();
  await expect(page).toHaveURL(/\/groups$/);
});

test("mobile: marketing and public forms fit the screen", async ({ page }) => {
  for (const p of ["/", "/features", "/pricing", "/security", "/c/grace-city/connect", "/c/grace-city/prayer", "/login", "/signup"]) {
    await page.goto(p);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `horizontal overflow on ${p}`).toBeLessThanOrEqual(1);
  }
});
