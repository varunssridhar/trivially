import { describe, expect, it } from "vitest";
import { RAMP, pickSet, type PoolQuestion } from "./pick-set";
import { seededRandom } from "./testing";

let n = 0;
const q = (difficulty: number, category: string): PoolQuestion => ({ id: `q${++n}`, difficulty, category });
const pool = (...specs: [number, string][]) => specs.map(([d, c]) => q(d, c));

describe("pickSet", () => {
  it("follows the ramp Easy, Easy, Medium, Hard, Nightmare with a different category in each slot", () => {
    const bank = pool([1, "A"], [1, "B"], [1, "C"], [2, "D"], [2, "E"], [3, "F"], [3, "G"], [4, "H"], [4, "A"], [4, "B"]);
    const picks = pickSet(bank, seededRandom(1))!;
    expect(picks.map((p) => p.question.difficulty)).toEqual([...RAMP]);
    expect(picks.map((p) => p.position)).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(picks.map((p) => p.question.category)).size).toBe(5);
    expect(new Set(picks.map((p) => p.question.id)).size).toBe(5);
  });

  it("borrows the nearest difficulty when a pool is empty", () => {
    const bank = pool([1, "A"], [1, "B"], [2, "C"], [3, "D"], [3, "E"]); // no Nightmare
    const picks = pickSet(bank, seededRandom(1))!;
    expect(picks[4]).toMatchObject({ wanted: 4, question: { difficulty: 3 } });
    expect(picks.filter((p) => p.question.difficulty !== p.wanted)).toHaveLength(1);
  });

  it("prefers the easier difficulty on a tie", () => {
    const bank = pool([1, "A"], [1, "B"], [2, "C"], [2, "D"], [4, "E"]); // no Hard: 2 and 4 are equally near
    const hard = pickSet(bank, seededRandom(1))![3]!;
    expect(hard.wanted).toBe(3);
    expect(hard.question.difficulty).toBe(2);
  });

  it("borrows when the only questions left are in a category already used", () => {
    const bank = pool([1, "A"], [1, "B"], [2, "C"], [3, "D"], [4, "A"], [3, "E"]);
    const picks = pickSet(bank, seededRandom(3))!;
    expect(new Set(picks.map((p) => p.question.category)).size).toBe(5);
  });

  it("finds a valid set by backtracking when an early choice would block a later slot", () => {
    // Slot 5 (Nightmare) has a single question, in category A. Slot 1 or 2 must not take A.
    const bank = pool([4, "A"], [1, "A"], [1, "B"], [1, "C"], [2, "D"], [3, "E"]);
    for (let seed = 1; seed <= 20; seed++) {
      const picks = pickSet(bank, seededRandom(seed))!;
      expect(picks).not.toBeNull();
      expect(new Set(picks.map((p) => p.question.category)).size).toBe(5);
      expect(picks[4]!.question.difficulty).toBe(4);
    }
  });

  it("returns null when there are fewer than 5 questions or fewer than 5 categories", () => {
    expect(pickSet(pool([1, "A"], [1, "B"], [2, "C"], [3, "D"]), seededRandom(1))).toBeNull();
    expect(pickSet(pool([1, "A"], [1, "A"], [2, "B"], [3, "C"], [4, "D"], [4, "D"]), seededRandom(1))).toBeNull();
  });

  it("is deterministic for a given random, and varies with it", () => {
    const bank = Array.from({ length: 60 }, (_, i) => q((i % 4) + 1, "ABCDEFGH"[i % 8]!));
    const ids = (seed: number) => pickSet(bank, seededRandom(seed))!.map((p) => p.question.id).join();
    expect(ids(1)).toBe(ids(1));
    expect(new Set([1, 2, 3, 4, 5].map(ids)).size).toBeGreaterThan(1);
  });
});
