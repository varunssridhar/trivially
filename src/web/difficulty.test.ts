import { describe, expect, it } from "vitest";
import { DIFFICULTIES, difficulty, hostReaction } from "./difficulty";

describe("hostReaction", () => {
  it("reacts to a correct Hard and a correct Nightmare", () => {
    expect(hostReaction(3, true, false)).toBe("Didn't even need to phone a friend.");
    expect(hostReaction(4, true, false)).toBe("I'm Ken Jennings energy.");
  });

  it("reacts gently to a missed Easy", () => {
    expect(hostReaction(1, false, false)).toBe("That was a gimme…");
  });

  it("says nothing in every other case", () => {
    const quiet: [number, boolean][] = [
      [1, true],
      [2, true],
      [2, false],
      [3, false],
      [4, false],
    ];
    for (const [tier, correct] of quiet) expect(hostReaction(tier, correct, false)).toBeNull();
  });

  it("never teases a pass, even on an Easy", () => {
    expect(hostReaction(1, false, true)).toBeNull();
  });

  it("keeps every reaction free of mocking words", () => {
    const all = [hostReaction(3, true, false), hostReaction(4, true, false), hostReaction(1, false, false)];
    for (const line of all) expect(line).not.toMatch(/\b(idiot|dumb|stupid|bad|fail|wrong)\b/i);
  });
});

describe("difficulty", () => {
  it("has four tiers, each with a plain label and a tagline for the bulb key", () => {
    expect(DIFFICULTIES.map((tier) => tier.label)).toEqual(["Easy", "Medium", "Hard", "Nightmare"]);
    for (const tier of DIFFICULTIES) expect(tier.tagline.length).toBeGreaterThan(0);
  });

  it("treats an unknown tier as the hardest", () => {
    expect(difficulty(99).label).toBe("Nightmare");
  });
});
