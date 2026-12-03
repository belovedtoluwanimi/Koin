import { describe, expect, it } from "vitest";
import { dateToZonedInput, formatDateTime, zonedInputToDate } from "@/lib/utils";

describe("church time zone date-times", () => {
  it("reads datetime-local values as wall-clock time in the church's zone", () => {
    expect(zonedInputToDate("2026-12-10T18:30", "Africa/Lagos")?.toISOString()).toBe("2026-12-10T17:30:00.000Z");
    expect(zonedInputToDate("2026-12-10T18:30", "America/New_York")?.toISOString()).toBe("2026-12-10T23:30:00.000Z");
    expect(zonedInputToDate("2026-12-10T18:30", "UTC")?.toISOString()).toBe("2026-12-10T18:30:00.000Z");
  });

  it("handles daylight saving time", () => {
    // London is on BST (UTC+1) in July and GMT in January.
    expect(zonedInputToDate("2026-07-01T09:00", "Europe/London")?.toISOString()).toBe("2026-07-01T08:00:00.000Z");
    expect(zonedInputToDate("2026-01-01T09:00", "Europe/London")?.toISOString()).toBe("2026-01-01T09:00:00.000Z");
  });

  it("rejects junk and passes absolute timestamps through", () => {
    expect(zonedInputToDate("", "Africa/Lagos")).toBeNull();
    expect(zonedInputToDate("next tuesday-ish", "Africa/Lagos")).toBeNull();
    expect(zonedInputToDate("2026-12-10T18:30:00Z", "Africa/Lagos")?.toISOString()).toBe("2026-12-10T18:30:00.000Z");
  });

  it("round-trips through the input format and displays in the church's zone", () => {
    const at = new Date("2026-12-10T17:30:00Z");
    expect(dateToZonedInput(at, "Africa/Lagos")).toBe("2026-12-10T18:30");
    expect(zonedInputToDate(dateToZonedInput(at, "Asia/Kolkata"), "Asia/Kolkata")?.getTime()).toBe(at.getTime());
    expect(formatDateTime(at, "Africa/Lagos")).toMatch(/10 Dec( 2026)?, 18:30/);
  });
});
