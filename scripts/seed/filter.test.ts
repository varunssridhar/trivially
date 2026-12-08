import { describe, expect, it } from "vitest";
import { choiceOnlyReason } from "./filter";
import type { OpenTdbQuestion } from "./types";
import sample from "./__fixtures__/opentdb-sample.json";

/**
 * The fixture is real Open Trivia DB data (fetched 2026-12-07), labelled by hand:
 *  - a reason: the question only works with its choices
 *  - "keep": it stands on its own
 *  - "keep_known_miss": choice-dependent, but with no marker word the filter can see.
 *    The LLM rewrite step is expected to skip these.
 */
const cases = sample as { expect: string; question: OpenTdbQuestion }[];

describe("choiceOnlyReason", () => {
  for (const c of cases.filter((c) => !c.expect.startsWith("keep"))) {
    it(`rejects (${c.expect}): ${c.question.question.slice(0, 70)}`, () => {
      expect(choiceOnlyReason(c.question)).toBe(c.expect);
    });
  }

  for (const c of cases.filter((c) => c.expect === "keep")) {
    it(`keeps: ${c.question.question.slice(0, 70)}`, () => {
      expect(choiceOnlyReason(c.question)).toBeNull();
    });
  }

  it("does not catch negation questions that have no marker word (left to the LLM)", () => {
    for (const c of cases.filter((c) => c.expect === "keep_known_miss")) {
      expect(choiceOnlyReason(c.question)).toBeNull();
    }
  });

  it("is not thrown by double spaces in the question", () => {
    const q = cases.find((c) => c.question.question.includes("Which of the following  British"));
    expect(q).toBeDefined();
    expect(choiceOnlyReason(q!.question)).toBe("refers_to_choices");
  });

  it("flags 'None of the Above' even when it is a wrong choice", () => {
    const q = cases.find((c) => c.question.question.startsWith("Out of the 3 Tots"))!;
    expect(q.question.incorrect_answers).toContain("None of the Above");
    expect(choiceOnlyReason(q.question)).toBe("choice_marker_answer");
  });
});
