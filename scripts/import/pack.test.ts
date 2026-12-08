import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parsePack, sourceIdFor, splitDuplicates, type Pack } from "./pack";

const question = {
  text: "Which planet in our solar system spins tipped over on its side?",
  canonical_answer: "Uranus",
  accepted_answers: ["Uranus"],
  category: "Science & Nature",
  difficulty: 2,
  source_url: "https://science.nasa.gov/uranus/",
};

const parse = (overrides: Record<string, unknown> = {}, packOverrides: Record<string, unknown> = {}) =>
  parsePack(
    JSON.stringify({ name: "p", author: "a", questions: [{ ...question, ...overrides }], ...packOverrides }),
  );

function errorsOf(result: ReturnType<typeof parsePack>) {
  expect(result.ok).toBe(false);
  return result.ok ? "" : result.errors.join("\n");
}

describe("parsePack", () => {
  it("accepts the example in data/packs/README.md", () => {
    const readme = readFileSync("data/packs/README.md", "utf8");
    const example = readme.match(/```json\n([\s\S]*?)```/)![1]!;
    expect(parsePack(example)).toMatchObject({ ok: true });
  });

  it("fills in the optional fields", () => {
    const result = parse();
    expect(result.ok && result.pack.questions[0]).toMatchObject({
      as_of: null,
      time_sensitive: false,
      why_fact: null,
    });
  });

  it("puts the canonical answer first among the accepted answers", () => {
    const result = parse({ canonical_answer: "JFK", accepted_answers: ["John F. Kennedy", "jfk"] });
    expect(result.ok && result.pack.questions[0]!.accepted_answers).toEqual(["JFK", "John F. Kennedy"]);
  });

  it.each([
    ["no accepted answers", { accepted_answers: [] }, "accepted_answers"],
    ["7 accepted answers", { accepted_answers: ["a", "b", "c", "d", "e", "f", "g"] }, "accepted_answers"],
    ["6 answers that leave out the canonical one", { accepted_answers: ["a", "b", "c", "d", "e", "f"] }, "more than 6"],
    ["an unknown category", { category: "Science" }, "category"],
    ["a difficulty of 5", { difficulty: 5 }, "difficulty"],
    ["a fractional difficulty", { difficulty: 1.5 }, "difficulty"],
    ["a missing source_url", { source_url: undefined }, "source_url"],
    ["a null source_url", { source_url: null }, "source_url"],
    ["a source_url that is not a web link", { source_url: "javascript:alert(1)" }, "source_url"],
    ["an impossible date", { as_of: "2026-02-30" }, "as_of"],
    ["time_sensitive without as_of", { time_sensitive: true }, "required when time_sensitive"],
    ["an empty question", { text: "   " }, "text"],
    ["a misspelled field", { why_fcat: "x" }, "why_fcat"],
  ])("rejects %s", (_label, overrides, expected) => {
    expect(errorsOf(parse(overrides))).toContain(expected);
  });

  it("says which question is wrong", () => {
    expect(errorsOf(parse({ difficulty: 9 }))).toContain("questions[0].difficulty");
  });

  it("rejects a pack with no author or no questions, and invalid JSON", () => {
    expect(errorsOf(parse({}, { author: "" }))).toContain("author");
    expect(errorsOf(parse({}, { questions: [] }))).toContain("questions");
    expect(errorsOf(parsePack("{"))).toContain("not valid JSON");
  });
});

describe("duplicates", () => {
  const pack = (parse() as { ok: true; pack: Pack }).pack;
  const q = pack.questions[0]!;

  it("skips a question already in the database, ignoring case and punctuation", () => {
    const { fresh, duplicates } = splitDuplicates([q], ["which planet in our solar system spins tipped over on its side"]);
    expect(fresh).toHaveLength(0);
    expect(duplicates).toHaveLength(1);
  });

  it("skips repeats within the same pack", () => {
    const { fresh, duplicates } = splitDuplicates([q, { ...q, text: q.text.toUpperCase() }], []);
    expect(fresh).toHaveLength(1);
    expect(duplicates).toHaveLength(1);
  });

  it("gives the same source_id to the same question", () => {
    expect(sourceIdFor(q.text)).toBe(sourceIdFor(`  ${q.text.toLowerCase()} `));
  });
});
