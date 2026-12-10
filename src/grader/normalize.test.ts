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
  it("drops apostrophes without splitting the word", () => {
    expect(normalizeAnswer("Don\u2019t")).toBe("dont");
    expect(normalizeAnswer("O'Brien")).toBe("obrien");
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

describe("number words", () => {
  const cases: [string, string][] = [
    ["seven", "7"],
    ["Seven", "7"],
    ["zero", "0"],
    ["forty two", "42"],
    ["twenty-one", "21"],
    ["nineteen", "19"],
    ["one hundred and five", "105"],
    ["two hundred", "200"],
    ["a hundred", "100"],
    ["a thousand", "1000"],
    ["two thousand twenty four", "2024"],
    ["one million two hundred thousand", "1200000"],
    ["seven samurai", "7 samurai"],
    ["Apollo Thirteen", "apollo 13"],
  ];
  it.each(cases)("reads %j as %j", (input, expected) => {
    expect(normalizeAnswer(input)).toBe(expected);
  });
  it("matches digits against words either way round", () => {
    expect(matchesAny("seven", ["7"])).toBe(true);
    expect(matchesAny("7", ["Seven"])).toBe(true);
    expect(matchesAny("one hundred", ["100", "a hundred"])).toBe(true);
    expect(matchesAny("six", ["7"])).toBe(false);
  });
  it("leaves spoken years and ordinals alone", () => {
    expect(normalizeAnswer("nineteen eighty four")).toBe("19 84");
    expect(normalizeAnswer("fourth")).toBe("fourth");
  });
  it("only reads whole words", () => {
    expect(normalizeAnswer("Tone")).toBe("tone");
    expect(normalizeAnswer("someone")).toBe("someone");
  });
});
