import { describe, expect, it } from "vitest";
import { matchesAny, normalizeAnswer } from "./normalize";

// Answers are taken from real Open Trivia DB questions.
describe("normalizeAnswer", () => {
  it("lowercases and drops punctuation", () => {
    expect(normalizeAnswer("Complementary metal–oxide–semiconductor")).toBe(
      "complementary metal oxide semiconductor",
    );
  });
  it("drops a leading article", () => {
    expect(normalizeAnswer("The Brothers Karamazov")).toBe("brothers karamazov");
  });
  it("folds accents", () => {
    expect(normalizeAnswer("Fönster")).toBe("fonster");
  });
  it("treats & as and, and collapses whitespace", () => {
    expect(normalizeAnswer("  Mr. Game & Watch ")).toBe("mr game and watch");
  });
});

describe("matchesAny", () => {
  it("matches a spelling variant of an accepted answer", () => {
    expect(matchesAny("sacha baron cohen", ["Sacha Baron Cohen", "Baron Cohen"])).toBe(true);
  });
  it("does not match a different answer", () => {
    expect(matchesAny("Unix", ["Linux"])).toBe(false);
  });
  it("never matches an empty answer", () => {
    expect(matchesAny("  ", ["", "x"])).toBe(false);
  });
});
