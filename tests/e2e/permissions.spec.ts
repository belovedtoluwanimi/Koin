import { expect, test } from "@playwright/test";
import { login, personId } from "./helpers";

test.describe("permissions are enforced server-side", () => {
  test("Follow-Up Leader: follow-up yes; care, admin and export no", async ({ page }) => {
    await login(page, "john@gracecity.demo");
    await page.goto("/w/grace-city/follow-up");
    await expect(page.getByRole("heading", { name: "Follow-Up", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Care" })).toHaveCount(0);
    await page.goto("/w/grace-city/care");
    await expect(page.getByText("You don't have access to care")).toBeVisible();
    await page.goto("/w/grace-city/admin/team");
    await expect(page.getByText(/You don't have access/)).toBeVisible();
    const api = page.context().request;
    expect((await api.get("/api/v1/orgs/grace-city/people/export")).status()).toBe(403);
    const caseRes = await api.get("/api/v1/orgs/grace-city/care/00000000-0000-0000-0000-000000000000");
    expect(caseRes.status()).toBe(403);
  });

  test("Prayer Team cannot open the people directory, and search hides people", async ({ page }) => {
    await login(page, "ruth@gracecity.demo");
    await page.goto("/w/grace-city/people");
    await expect(page.getByText("You don't have access to the people directory")).toBeVisible();
    const res = await page.context().request.get("/api/v1/orgs/grace-city/search?q=Sarah");
    const json = (await res.json()) as { results: { type: string }[] };
    expect(json.results.every((r) => r.type === "Prayer")).toBe(true);
    expect((await page.context().request.get("/api/v1/orgs/grace-city/people")).status()).toBe(403);
  });

  test("Care Team cannot read private pastoral notes through the UI or API", async ({ page }) => {
    await login(page, "esther@gracecity.demo");
    await page.goto("/w/grace-city/care");
    const first = page.locator("main li a[href*='/care/']").first();
    const href = await first.getAttribute("href");
    await page.goto(href!);
    await expect(page.getByText(/private pastoral note.* restricted/)).toBeVisible();
    await expect(page.getByText("Confidential:")).toHaveCount(0);
    const id = href!.split("/").pop();
    const body = await (await page.context().request.get(`/api/v1/orgs/grace-city/care/${id}`)).text();
    expect(body).not.toContain("Confidential");
  });

  test("Pastor sees private notes; a Group Leader can't open someone's profile by URL", async ({ page, browser }) => {
    await login(page, "david@gracecity.demo");
    await page.goto("/w/grace-city/care");
    await page.locator("main li a[href*='/care/']").first().click();
    await expect(page.getByText(/Confidential:/).first()).toBeVisible();

    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    await login(p2, "grace@gracecity.demo");
    const sarah = await personId("Sarah", "Johnson");
    await p2.goto(`/w/grace-city/people/${sarah}`);
    await expect(p2.getByText("You don't have access to people profiles")).toBeVisible();
    await ctx2.close();
  });

  test("mutating API calls require a same-origin request (CSRF)", async ({ page }) => {
    await login(page, "admin@gracecity.demo");
    const api = page.context().request;
    const cross = await api.post("/api/v1/orgs/grace-city/people", { data: { firstName: "Csrf" }, headers: { Origin: "https://evil.example" } });
    expect(cross.status()).toBe(403);
    const same = await api.post("/api/v1/orgs/grace-city/people", {
      data: { firstName: "Api", lastName: "Created", organizationId: "00000000-0000-0000-0000-000000000000" },
      headers: { Origin: new URL(page.url()).origin },
    });
    expect(same.status()).toBe(201);
  });
});
