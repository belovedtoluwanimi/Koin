import { expect, test } from "@playwright/test";
import { login, personId } from "./helpers";

test.describe("Church A ↔ Church B isolation (UI, server, API)", () => {
  test("Hope Chapel's admin cannot reach anything in Grace City", async ({ page, request }) => {
    const sarah = await personId("Sarah", "Johnson");
    await login(page, "admin@hopechapel.demo");

    for (const path of ["/w/grace-city", "/w/grace-city/people", `/w/grace-city/people/${sarah}`, "/w/grace-city/care", "/w/grace-city/admin/team"]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(404);
      await expect(page.getByText("Sarah Johnson")).toHaveCount(0);
    }
    // Swapping the slug for their own church doesn't make Grace City's ids resolve either.
    await page.goto(`/w/hope-chapel/people/${sarah}`);
    await expect(page.getByText("We couldn't find that.")).toBeVisible();
    await expect(page.getByText("Sarah Johnson")).toHaveCount(0);

    const api = page.context().request;
    expect((await api.get("/api/v1/orgs/grace-city/people")).status()).toBe(404);
    expect((await api.get(`/api/v1/orgs/grace-city/people/${sarah}`)).status()).toBe(404);
    expect((await api.get(`/api/v1/orgs/hope-chapel/people/${sarah}`)).status()).toBe(404);
    expect((await api.get("/api/v1/orgs/grace-city/people/export")).status()).toBe(404);
    const search = await api.get("/api/v1/orgs/hope-chapel/search?q=Sarah%20Johnson");
    expect(JSON.stringify(await search.json())).not.toContain(sarah);

    // Unauthenticated requests get nothing.
    expect((await request.get("/api/v1/orgs/grace-city/people")).status()).toBe(401);
  });

  test("Grace City never sees Hope Chapel's private prayer", async ({ page }) => {
    await login(page, "admin@gracecity.demo");
    await page.goto("/w/grace-city/prayer?filter=all");
    await expect(page.getByText("Hope Chapel private request")).toHaveCount(0);
    const res = await page.context().request.get("/api/v1/orgs/grace-city/prayer?filter=all");
    expect(await res.text()).not.toContain("Hope Chapel");
  });
});
