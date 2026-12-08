import { describe, expect, it } from "vitest";
import { RewriteSchema, toRewriteResult } from "./llm";
import { sourceDifficulty } from "./types";

const ok = {
  verdict: "ok" as const,
  skip_reason: "none" as const,
  question: "What does DNA stand for?",
  canonical_answer: "Deoxyribonucleic Acid",
  accepted_answers: [] as string[],
  difficulty: "medium" as const,
  why_fact: "",
  note: "",
};

describe("sourceDifficulty", () => {
  it("keeps Open Trivia DB's three labels and nothing else", () => {
    expect(["easy", "medium", "hard"].map(sourceDifficulty)).toEqual(["easy", "medium", "hard"]);
    expect(sourceDifficulty("expert")).toBeNull();
  });
});

describe("toRewriteResult", () => {
  it("accepts a single natural form (1 accepted answer)", () => {
    const r = toRewriteResult(ok);
    expect(r).toMatchObject({ kind: "ok", acceptedAnswers: ["Deoxyribonucleic Acid"], difficulty: 2 });
  });

  it("puts the canonical answer first and drops duplicates", () => {
    const r = toRewriteResult({
      ...ok,
      accepted_answers: ["DNA", "deoxyribonucleic acid", "The Deoxyribonucleic Acid", "DNA"],
    });
    expect(r).toMatchObject({ kind: "ok", acceptedAnswers: ["Deoxyribonucleic Acid", "DNA"] });
  });

  it("caps accepted answers at 6", () => {
    const r = toRewriteResult({ ...ok, accepted_answers: ["a1", "b2", "c3", "d4", "e5", "f6", "g7"] });
    expect(r.kind === "ok" && r.acceptedAnswers).toHaveLength(6);
  });

  it("passes a skip reason through", () => {
    expect(toRewriteResult({ ...ok, verdict: "skip", skip_reason: "disputed_answer", note: "doubtful" })).toEqual({
      kind: "skip",
      reason: "disputed_answer",
      note: "doubtful",
    });
  });

  it("accepts dull as a skip reason", () => {
    const out = RewriteSchema.parse({ ...ok, verdict: "skip", skip_reason: "dull", note: "rote recall" });
    expect(toRewriteResult(out)).toEqual({ kind: "skip", reason: "dull", note: "rote recall" });
  });

  it("keeps the why_fact, and stores none when it is empty", () => {
    expect(toRewriteResult({ ...ok, why_fact: " A fact. " })).toMatchObject({ whyFact: "A fact." });
    expect(toRewriteResult(ok)).toMatchObject({ whyFact: null });
  });

  it("treats a skip with no reason, or an empty question, as invalid output", () => {
    expect(toRewriteResult({ ...ok, verdict: "skip", skip_reason: "none" })).toMatchObject({ reason: "invalid_output" });
    expect(toRewriteResult({ ...ok, question: "  " })).toMatchObject({ kind: "skip", reason: "invalid_output" });
  });
});
