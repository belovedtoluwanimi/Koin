/** Attention items can be marked handled (until they change) or snoozed for a week, per team member. */
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { runInTenant } from "@/server/db";
import { attentionDismissals, followUpTasks } from "@/server/db/schema";
import { bringBackAttention, getAttention, getAttentionView, setAttentionAside } from "@/server/services/attention";
import { createPerson } from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

async function overdueTask(C: TestChurch, firstName: string) {
  const p = await createPerson(C.owner, { firstName, status: "regular" });
  await runInTenant(C.orgId, null, (tx) =>
    tx.insert(followUpTasks).values({ organizationId: C.orgId, personId: p.id, title: "Call", method: "call", dueAt: new Date(Date.now() - 3 * 86400_000) }),
  );
  return p;
}
const keys = async (ctx: Parameters<typeof getAttention>[0]) => (await getAttention(ctx)).map((i) => i.key);

describe("attention: handled and snoozed", () => {
  it("handled hides an item until something new appears in it; it's per person", async () => {
    const C = await makeChurch("Handled");
    const pastor = await C.member("pastor", "Pastor H");
    await overdueTask(C, "Ade");
    expect(await keys(C.owner)).toContain("followup.overdue");

    await setAttentionAside(C.owner, "followup.overdue", "handled");
    expect(await keys(C.owner)).not.toContain("followup.overdue");
    const view = await getAttentionView(C.owner);
    expect(view.setAside.find((i) => i.key === "followup.overdue")).toMatchObject({ mode: "handled", until: null });
    // Someone else still sees it.
    expect(await keys(pastor)).toContain("followup.overdue");

    // A new overdue follow-up brings it back.
    await overdueTask(C, "Bola");
    expect(await keys(C.owner)).toContain("followup.overdue");
  });

  it("snooze hides an item for a week even if it changes, and can be brought back", async () => {
    const C = await makeChurch("Snooze");
    await overdueTask(C, "Chi");
    await setAttentionAside(C.owner, "followup.overdue", "snoozed");
    await overdueTask(C, "Dupe");
    expect(await keys(C.owner)).not.toContain("followup.overdue");
    const [d] = await runInTenant(C.orgId, null, (tx) => tx.select().from(attentionDismissals).where(eq(attentionDismissals.organizationId, C.orgId)));
    const days = (d!.until!.getTime() - Date.now()) / 86400_000;
    expect(days).toBeGreaterThan(6);
    expect(days).toBeLessThanOrEqual(7);

    await bringBackAttention(C.owner, "followup.overdue");
    expect(await keys(C.owner)).toContain("followup.overdue");

    // Once the week is over it shows again.
    await setAttentionAside(C.owner, "followup.overdue", "snoozed");
    await runInTenant(C.orgId, null, (tx) => tx.update(attentionDismissals).set({ until: new Date(Date.now() - 1000) }).where(eq(attentionDismissals.organizationId, C.orgId)));
    expect(await keys(C.owner)).toContain("followup.overdue");
  });

  it("refuses an item that isn't showing", async () => {
    const C = await makeChurch("Nothing");
    await expect(setAttentionAside(C.owner, "followup.overdue", "handled")).rejects.toThrow("already cleared");
  });
});
