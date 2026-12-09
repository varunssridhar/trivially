import { describe, expect, it } from "vitest";
import { applyQualityChecks, containsAnswer, findRepeat } from "./quality";
import type { Verdict } from "./verify";

describe("containsAnswer", () => {
  it("finds an accepted answer written in the question", () => {
    const q = "Which city is home to Fiat, short for Fabbrica Italiana Automobili Torino?";
    expect(containsAnswer(q, ["Turin", "Torino"])).toBe(true);
  });
  it("matches whole words only", () => {
    expect(containsAnswer("Which cartoon features a Scarecrow?", ["Scar"])).toBe(false);
  });
  it("ignores one-letter answers", () => {
    expect(containsAnswer("Which blood type has a name that is a vowel?", ["A"])).toBe(false);
  });
});

describe("findRepeat", () => {
  const bank = [
    {
      text: 'Who wrote the fantasy novel series "A Song of Ice and Fire", which begins with "A Game of Thrones"?',
      canonicalAnswer: "George R. R. Martin",
    },
    { text: "Who was the 40th President of the United States?", canonicalAnswer: "Ronald Reagan" },
  ];
  it("finds a rewording of the same question", () => {
    const again = {
      text: 'Who wrote the "A Song of Ice and Fire" fantasy novel series, which inspired the TV show Game of Thrones?',
      canonicalAnswer: "George R. R. Martin",
    };
    expect(findRepeat(again, bank)).toBe(bank[0]);
  });
  it("allows a different question with the same answer", () => {
    const other = {
      text: 'Which US president used the slogan "Let\'s Make America Great Again" in 1980?',
      canonicalAnswer: "Ronald Reagan",
    };
    expect(findRepeat(other, bank)).toBeUndefined();
  });
  it("allows similar wording with a different answer", () => {
    const other = { text: "Who was the 41st President of the United States?", canonicalAnswer: "George H. W. Bush" };
    expect(findRepeat(other, bank)).toBeUndefined();
  });
});

describe("applyQualityChecks", () => {
  const approved: Verdict = { status: "approved", verifierAnswer: "Seoul", whyFact: null };
  const question = { text: "What is the capital of South Korea?", canonicalAnswer: "Seoul", acceptedAnswers: ["Seoul"] };

  it("leaves a clean question approved", () => {
    expect(applyQualityChecks(approved, question, [])).toBe(approved);
  });
  it("holds back a repeat, saying which question", () => {
    const result = applyQualityChecks(approved, question, [question]);
    expect(result).toMatchObject({ status: "draft" });
    expect(result.draftReason).toContain(question.text);
  });
  it("keeps a draft's first reason", () => {
    const draft: Verdict = { ...approved, status: "draft", draftReason: "verifier was not confident" };
    expect(applyQualityChecks(draft, question, [question])).toBe(draft);
  });
});
