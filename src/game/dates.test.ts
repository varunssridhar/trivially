import { describe, expect, it } from "vitest";
import { addDays, isDateString, newYorkDate, yearBefore } from "./dates";

describe("newYorkDate", () => {
  it("turns over at midnight in New York, not in UTC (winter, UTC-5)", () => {
    expect(newYorkDate(new Date("2026-12-11T04:59:59Z"))).toBe("2026-12-10"); // 11:59:59pm
    expect(newYorkDate(new Date("2026-12-11T05:00:00Z"))).toBe("2026-12-11"); // 12:00:00am
    expect(newYorkDate(new Date("2026-12-11T05:01:00Z"))).toBe("2026-12-11"); // 12:01am
  });
  it("follows daylight saving (summer, UTC-4)", () => {
    expect(newYorkDate(new Date("2026-07-05T03:59:59Z"))).toBe("2026-07-04");
    expect(newYorkDate(new Date("2026-07-05T04:00:00Z"))).toBe("2026-07-05");
  });
  it("handles the spring-forward and fall-back days", () => {
    expect(newYorkDate(new Date("2026-03-08T06:59:59Z"))).toBe("2026-03-08"); // 1:59am EST, just before the jump
    expect(newYorkDate(new Date("2026-03-09T03:59:59Z"))).toBe("2026-03-08"); // 11:59pm EDT
    expect(newYorkDate(new Date("2026-03-09T04:00:00Z"))).toBe("2026-03-09");
    expect(newYorkDate(new Date("2026-11-02T04:59:59Z"))).toBe("2026-11-01"); // 11:59pm EST after falling back
    expect(newYorkDate(new Date("2026-11-02T05:00:00Z"))).toBe("2026-11-02");
  });
});

describe("addDays", () => {
  it("is plain calendar arithmetic, across months, years, leap days and daylight saving", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-07", 2)).toBe("2026-03-09");
    expect(addDays("2026-10-31", 2)).toBe("2026-11-02");
    expect(addDays("2026-12-10", 0)).toBe("2026-12-10");
  });
});

describe("isDateString", () => {
  it("accepts real dates only", () => {
    expect(isDateString("2026-12-10")).toBe(true);
    for (const bad of ["2026-13-01", "2026-02-30", "2026-1-1", "12/10/2026", "", "tomorrow"]) {
      expect(isDateString(bad)).toBe(false);
    }
  });
});

describe("yearBefore", () => {
  it("is the same day a year earlier", () => {
    expect(yearBefore("2026-12-10")).toBe("2025-12-10");
    expect(yearBefore("2028-02-29")).toBe("2027-02-28");
  });
});
