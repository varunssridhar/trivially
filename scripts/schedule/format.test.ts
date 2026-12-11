import { describe, expect, it } from "vitest";
import type { ScheduleResult } from "../../src/game";
import { formatSchedule } from "./format";

const set = (date: string, nightmare: number): ScheduleResult["planned"][number] => ({
  date,
  picks: [
    { position: 1, questionId: "a", text: "First?", category: "Geography", difficulty: 1, wanted: 1 },
    { position: 2, questionId: "b", text: "Second?", category: "Music", difficulty: 1, wanted: 1 },
    { position: 3, questionId: "c", text: "Third?", category: "Art", difficulty: 2, wanted: 2 },
    { position: 4, questionId: "d", text: "Fourth?", category: "Sports", difficulty: 3, wanted: 3 },
    { position: 5, questionId: "e", text: "x".repeat(100), category: "Computers", difficulty: nightmare, wanted: 4 },
  ],
});

const result = (dryRun: boolean): ScheduleResult => ({
  dryRun,
  created: dryRun ? [] : ["2026-12-10", "2026-12-11"],
  planned: [set("2026-12-10", 4), set("2026-12-11", 3)],
  existing: ["2026-12-12"],
  skipped: [],
  warnings: ["2026-12-11 position 5: no unused difficulty 4 question, borrowed difficulty 3"],
});

const unused = new Map([[1, 10], [2, 5], [3, 4], [4, 1]]);

describe("formatSchedule", () => {
  it("says a dry run wrote nothing, lists each set, marks borrows, and shows the warnings", () => {
    const text = formatSchedule(result(true), "2026-12-10", 2, unused);
    expect(text.startsWith("DRY RUN: nothing was written.")).toBe(true);
    expect(text).toContain("2026-12-10\n  1  Easy");
    expect(text).toContain("would create  2");
    expect(text).toContain("existing      1");
    expect(text).toContain("borrowed      1");
    expect(text).toContain("<- borrowed: the Nightmare slot has no question left");
    expect(text).toContain("Warnings (1):\n  2026-12-11 position 5");
  });
  it("shortens long question text", () => {
    const line = formatSchedule(result(true), "2026-12-10", 2, unused).split("\n").find((l) => l.includes("xxxx"))!;
    expect(line).toContain("…");
    expect(line).not.toContain("x".repeat(70));
  });
  it("shows what is left before and after the plan in a dry run", () => {
    const text = formatSchedule(result(true), "2026-12-10", 2, unused);
    expect(text).toContain("now:        Easy 10, Medium 5, Hard 4, Nightmare 1");
    expect(text).toContain("after plan: Easy 6, Medium 3, Hard 1, Nightmare 0"); // used: 4 Easy, 2 Medium, 3 Hard, 1 Nightmare
  });
  it("is plain about a real run: created, and no dry-run banner", () => {
    const text = formatSchedule(result(false), "2026-12-10", 2, unused);
    expect(text).not.toContain("DRY RUN");
    expect(text).toContain("created       2");
    expect(text).toContain("Unused approved questions left: Easy 10");
  });
  it("uses the singular for one day", () => {
    expect(formatSchedule({ ...result(true), planned: [set("2026-12-10", 4)] }, "2026-12-10", 1, unused)).toContain("for 1 day\n");
  });
});
