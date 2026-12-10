import { describe, expect, it } from "vitest";
import { allowedEdits, editDistance, fuzzyMatch } from "./fuzzy";

describe("allowedEdits", () => {
  it("scales with length: none up to 4, one up to 9, two beyond", () => {
    expect([1, 3, 4, 5, 9, 10, 20].map(allowedEdits)).toEqual([0, 0, 0, 1, 1, 2, 2]);
  });
});

describe("editDistance", () => {
  it("counts an insert, a delete, a substitution and a swap as one edit each", () => {
    expect(editDistance("nietzsche", "nietszche", 2)).toBe(1); // two letters swapped
    expect(editDistance("gandhi", "ghandi", 2)).toBe(2); // a letter moved two places is two edits
    expect(editDistance("kitten", "kittens", 2)).toBe(1);
    expect(editDistance("kitten", "kitte", 2)).toBe(1);
    expect(editDistance("kitten", "kitton", 2)).toBe(1);
  });
  it("stops early once past the limit", () => {
    expect(editDistance("abcdef", "uvwxyz", 1)).toBe(2);
    expect(editDistance("abc", "abcdefgh", 2)).toBe(3);
  });
});

describe("fuzzyMatch", () => {
  it("accepts one edit on a short answer and two on a long one", () => {
    expect(fuzzyMatch("Nietszche", ["Nietzsche"])).toBe("Nietzsche");
    expect(fuzzyMatch("Gandi", ["Gandhi"])).toBe("Gandhi");
    expect(fuzzyMatch("Mississipi", ["Mississippi"])).toBe("Mississippi");
    expect(fuzzyMatch("Schwarzeneger", ["Schwarzenegger"])).toBe("Schwarzenegger");
    expect(fuzzyMatch("Acropilis of Athns", ["Acropolis of Athens"])).toBe("Acropolis of Athens");
  });
  it("rejects more edits than the length allows", () => {
    expect(fuzzyMatch("Ghandi", ["Gandhi"])).toBeUndefined(); // two edits on a 6-letter answer
    expect(fuzzyMatch("Gndi", ["Gandhi"])).toBeUndefined();
    expect(fuzzyMatch("Mississ", ["Mississippi"])).toBeUndefined();
  });
  it("allows no edits on answers of 4 characters or fewer", () => {
    expect(fuzzyMatch("Cot", ["Cat"])).toBeUndefined();
    expect(fuzzyMatch("Iran", ["Iraq"])).toBeUndefined(); // a different country, one letter away
  });
  it("never edits numbers", () => {
    expect(fuzzyMatch("1454", ["1453"])).toBeUndefined();
    expect(fuzzyMatch("Apollo 12", ["Apollo 11"])).toBeUndefined();
    expect(fuzzyMatch("Apolo 11", ["Apollo 11"])).toBe("Apollo 11");
  });
  it("only matches whole answers, never a part", () => {
    const accepted = ["George Washington Carver"];
    expect(fuzzyMatch("Washington", accepted)).toBeUndefined();
    expect(fuzzyMatch("George Washington", accepted)).toBeUndefined();
    expect(fuzzyMatch("Carver", accepted)).toBeUndefined();
  });
  it("returns nothing for an empty answer", () => {
    expect(fuzzyMatch("  ", ["Cat"])).toBeUndefined();
  });
});
