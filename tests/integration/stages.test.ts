/** Follow-up stage milestones: reports and status changes keep working when a church edits its journey. */
import { describe, expect, it } from "vitest";
import * as fu from "@/server/services/followup";
import { reportsOverview } from "@/server/services/reports";
import { makeChurch } from "../support/factory";

type FollowUpReport = { returnRate: number | null; returnStage: string | null; connectionRate: number | null };

describe("stage milestones", () => {
  it("new churches start with first contact, came back and connected marked", async () => {
    const C = await makeChurch("Milestones");
    const stages = await fu.listStages(C.owner);
    expect(stages.filter((s) => s.milestone).map((s) => [s.name, s.milestone])).toEqual([
      ["Contacted", "contacted"],
      ["Returned", "returned"],
      ["Connected", "connected"],
    ]);
  });

  it("reports follow the milestone, not the position, after stages are renamed and reordered", async () => {
    const C = await makeChurch("Reorder");
    const before = await fu.listStages(C.owner);
    // Rename "Returned" and move it to second place. Its milestone travels with it.
    const returned = before.find((s) => s.milestone === "returned")!;
    const others = before.filter((s) => s.id !== returned.id);
    await fu.saveStages(C.owner, [others[0]!, { ...returned, name: "Came back to church" }, ...others.slice(1)].map((s) => ({ id: s.id, name: s.name })));
    const after = await fu.listStages(C.owner);
    const moved = after.find((s) => s.id === returned.id)!;
    expect(moved.position).toBe(1);
    expect(moved.milestone).toBe("returned");

    const v = await fu.createVisitor(C.owner, { firstName: "Funmi", phone: "+234 803 800 0001" });
    await fu.moveStage(C.owner, v.followUpId, moved.id);
    const report = (await reportsOverview(C.owner, 30)).sections.followup as FollowUpReport;
    expect(report.returnStage).toBe("Came back to church");
    expect(report.returnRate).toBe(100);
    expect(report.connectionRate).toBe(0);
  });

  it("each milestone marks one stage, never the final one; with none marked the figure is blank, not wrong", async () => {
    const C = await makeChurch("Rules");
    const s = await fu.listStages(C.owner);
    const rows = s.map((x) => ({ id: x.id, name: x.name, milestone: null as "returned" | null }));
    await expect(fu.saveStages(C.owner, rows.map((r, i) => (i < 2 ? { ...r, milestone: "returned" } : r)))).rejects.toThrow(/only mark one stage/);
    await expect(fu.saveStages(C.owner, rows.map((r, i) => (i === rows.length - 1 ? { ...r, milestone: "returned" } : r)))).rejects.toThrow(/last stage/);

    await fu.saveStages(C.owner, rows); // clear every milestone
    expect((await fu.listStages(C.owner)).some((x) => x.milestone)).toBe(false);
    await fu.createVisitor(C.owner, { firstName: "Blank", phone: "+234 803 800 0002" });
    const report = (await reportsOverview(C.owner, 30)).sections.followup as FollowUpReport;
    expect(report.returnRate).toBeNull();
    expect(report.returnStage).toBeNull();
  });

  it("reads the stage editor's form: the last stage sends no choice; no choices at all keeps them", () => {
    expect(fu.milestoneFrom(["", "contacted", "returned"], 1, 4)).toBe("contacted");
    expect(fu.milestoneFrom(["", "contacted", "returned"], 0, 4)).toBeNull();
    expect(fu.milestoneFrom(["", "contacted", "returned"], 3, 4)).toBeNull();
    expect(fu.milestoneFrom(["", "bogus", ""], 1, 4)).toBeNull();
    expect(fu.milestoneFrom([], 1, 4)).toBeUndefined();
  });
});
