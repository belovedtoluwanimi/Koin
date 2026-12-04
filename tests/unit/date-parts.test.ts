import { describe, expect, it } from "vitest";
import { composeDate, formatDayMonth, hasRealYear, nextOccurrence, splitDate, yearsSince } from "@/lib/dates";

describe("birthdays without a year", () => {
  it("composes day, month and optional year", () => {
    expect(composeDate("5", "3", "1990")).toBe("1990-03-05");
    expect(composeDate("5", "3", "")).toBe("0004-03-05");
    expect(composeDate("29", "2", "")).toBe("0004-02-29");
    expect(composeDate("", "", "")).toBe("");
  });
  it("rejects dates that don't exist or are half-filled", () => {
    expect(composeDate("31", "2", "")).toBe("invalid");
    expect(composeDate("29", "2", "2023")).toBe("invalid");
    expect(composeDate("12", "", "")).toBe("invalid");
    expect(composeDate("12", "4", "1850")).toBe("invalid");
  });
  it("splits back for editing, hiding the placeholder year", () => {
    expect(splitDate("0004-03-05")).toEqual({ day: "5", month: "3", year: "" });
    expect(splitDate("1990-03-05")).toEqual({ day: "5", month: "3", year: "1990" });
    expect(hasRealYear("0004-03-05")).toBe(false);
    expect(formatDayMonth("0004-03-05")).toBe("5 March");
    expect(formatDayMonth("1990-03-05")).toBe("5 March 1990");
  });
  it("still finds the next birthday", () => {
    expect(nextOccurrence("0004-03-05", "2026-12-04")).toBe("2027-03-05");
    expect(yearsSince("1990-03-05", "2027-03-05")).toBe(37);
  });
});
