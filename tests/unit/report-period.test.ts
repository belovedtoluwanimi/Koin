import { describe, expect, it } from "vitest";
import { countWeekdays, csvCell, parsePeriod } from "@/lib/report-period";

describe("report periods", () => {
  const today = "2026-12-07";
  it("reads presets and falls back to 30 days", () => {
    expect(parsePeriod({ days: "7" }, today, "Africa/Lagos")).toMatchObject({ from: "2026-12-01", to: today, days: 7, preset: 7 });
    expect(parsePeriod({ days: "13" }, today, "Africa/Lagos")).toMatchObject({ from: "2026-11-08", days: 30, preset: 30 });
    expect(parsePeriod({}, today, "Africa/Lagos").preset).toBe(30);
  });
  it("reads a custom range: swaps it if backwards, stops at today, caps at a year", () => {
    expect(parsePeriod({ from: "2026-11-01", to: "2026-11-30" }, today, "Africa/Lagos")).toMatchObject({ from: "2026-11-01", to: "2026-11-30", days: 30, preset: null });
    expect(parsePeriod({ from: "2026-11-30", to: "2026-11-01" }, today, "Africa/Lagos")).toMatchObject({ from: "2026-11-01", to: "2026-11-30" });
    expect(parsePeriod({ from: "2026-12-01", to: "2027-03-01" }, today, "Africa/Lagos").to).toBe(today);
    expect(parsePeriod({ from: "2020-01-01", to: "2026-12-07" }, today, "Africa/Lagos").days).toBe(366);
    expect(parsePeriod({ from: "2026-02-30", to: "nonsense" }, today, "Africa/Lagos")).toMatchObject({ to: today, days: 30 });
  });
  it("starts and ends at midnight in the church's time zone", () => {
    const p = parsePeriod({ from: "2026-11-01", to: "2026-11-30" }, today, "Africa/Lagos");
    expect(p.start.toISOString()).toBe("2026-10-31T23:00:00.000Z");
    expect(p.end.toISOString()).toBe("2026-11-30T23:00:00.000Z");
    expect(p.prevStart.toISOString()).toBe("2026-10-01T23:00:00.000Z");
  });
  it("counts meeting days", () => {
    expect(countWeekdays(3, "2026-11-01", "2026-11-30")).toBe(4); // Wednesdays in November 2026
    expect(countWeekdays(0, "2026-11-01", "2026-11-30")).toBe(5);
    expect(countWeekdays(1, "2026-12-07", "2026-12-07")).toBe(1);
    expect(countWeekdays(2, "2026-12-07", "2026-12-07")).toBe(0);
  });
  it("makes CSV cells safe", () => {
    expect(csvCell('Grace, "City"')).toBe('"Grace, ""City"""');
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell(-3)).toBe("-3");
    expect(csvCell(null)).toBe("");
  });
});
