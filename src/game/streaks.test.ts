import { describe, expect, it } from "vitest";
import { nextStreak } from "./streaks";

const state = (current: number, longest: number, lastPlayedDate: string | null) => ({ current, longest, lastPlayedDate });

describe("nextStreak", () => {
  it("starts at 1", () => {
    expect(nextStreak(null, "2026-12-10")).toEqual(state(1, 1, "2026-12-10"));
    expect(nextStreak(state(0, 0, null), "2026-12-10")).toEqual(state(1, 1, "2026-12-10"));
  });
  it("adds 1 when the last day played was yesterday, and moves longest up", () => {
    expect(nextStreak(state(3, 3, "2026-12-09"), "2026-12-10")).toEqual(state(4, 4, "2026-12-10"));
    expect(nextStreak(state(3, 9, "2026-12-09"), "2026-12-10")).toEqual(state(4, 9, "2026-12-10"));
  });
  it("is unchanged when the date was already played", () => {
    const prev = state(3, 5, "2026-12-10");
    expect(nextStreak(prev, "2026-12-10")).toEqual(prev);
  });
  it("is unchanged when a newer day was already played", () => {
    const prev = state(2, 2, "2026-12-11");
    expect(nextStreak(prev, "2026-12-10")).toEqual(prev);
  });
  it("starts again at 1 after a gap, keeping longest", () => {
    expect(nextStreak(state(7, 7, "2026-12-07"), "2026-12-10")).toEqual(state(1, 7, "2026-12-10"));
  });
  it("counts across month and daylight-saving boundaries", () => {
    expect(nextStreak(state(2, 2, "2026-10-31"), "2026-11-01").current).toBe(3);
    expect(nextStreak(state(2, 2, "2026-03-07"), "2026-03-08").current).toBe(3);
    expect(nextStreak(state(2, 2, "2026-12-31"), "2027-01-01").current).toBe(3);
  });
});
