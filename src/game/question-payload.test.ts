import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { questions } from "../db/schema";
import { toQuestionPayload } from "./question-payload";

type Input = Parameters<typeof toQuestionPayload>[0];

// A question row with a marker in every column, built from the schema itself, so a
// column added later is covered by these tests without anyone remembering to add it.
const columns = Object.keys(getTableColumns(questions));
const marker = (column: string) => `<<${column}>>`;
const fullRow = Object.fromEntries(columns.map((c) => [c, marker(c)]));

const SENT = ["text", "category", "difficultyEstimate"];

describe("toQuestionPayload", () => {
  it("has exactly the text, category, difficulty and position", () => {
    const payload = toQuestionPayload(fullRow as unknown as Input, 3);
    expect(Object.keys(payload).sort()).toEqual(["category", "difficulty", "position", "text"]);
    expect(payload).toEqual({
      position: 3,
      text: marker("text"),
      category: marker("category"),
      difficulty: marker("difficultyEstimate"),
    });
  });

  it("carries no other column of a full question row, however it is serialized", () => {
    // Guards the premise: the answer columns are really in the schema being checked.
    expect(columns).toEqual(expect.arrayContaining(["canonicalAnswer", "acceptedAnswers", "whyFact"]));

    const json = JSON.stringify(toQuestionPayload(fullRow as unknown as Input, 1));
    for (const column of columns.filter((c) => !SENT.includes(c))) {
      expect(json, `the payload leaks ${column}`).not.toContain(marker(column));
    }
  });

  it("has no answer fields and none of the answer text", () => {
    const row = {
      text: "What is the capital of South Korea?",
      category: "Geography",
      difficultyEstimate: 1,
      canonicalAnswer: "Seoul",
      acceptedAnswers: ["Seoul", "Seoul, South Korea"],
      whyFact: "Seoul has been the capital for over 600 years.",
    };
    const payload = toQuestionPayload(row, 1);
    expect(Object.keys(payload).filter((k) => /answer|fact/i.test(k))).toEqual([]);
    expect(JSON.stringify(payload)).not.toMatch(/seoul/i);
  });
});
