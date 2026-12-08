import { describe, expect, it } from "vitest";
import { toRewriteResult } from "./llm";

const ok = {
  verdict: "ok" as const,
  skip_reason: "none" as const,
  question: "What does DNA stand for?",
  canonical_answer: "Deoxyribonucleic Acid",
  accepted_answers: [] as string[],
  difficulty: "medium" as const,
  note: "",
};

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

  it("treats a skip with no reason, or an empty question, as invalid output", () => {
    expect(toRewriteResult({ ...ok, verdict: "skip", skip_reason: "none" })).toMatchObject({ reason: "invalid_output" });
    expect(toRewriteResult({ ...ok, question: "  " })).toMatchObject({ kind: "skip", reason: "invalid_output" });
  });
});
