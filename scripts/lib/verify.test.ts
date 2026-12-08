import { describe, expect, it } from "vitest";
import { judgeAnswer, judgeFact } from "./verify";

const answered = (answer: string, confident = true) => ({ kind: "ok" as const, value: { answer, confident } });
const judged = (is_true: boolean, confident: boolean) => ({
  kind: "ok" as const,
  value: { is_true, confident, problem: "" },
});

describe("judgeAnswer", () => {
  it("approves a confident matching answer", () => {
    expect(judgeAnswer(answered("uranus"), ["Uranus"]).status).toBe("approved");
  });
  it("keeps a draft on a mismatch, low confidence or a refusal, saying why", () => {
    expect(judgeAnswer(answered("Neptune"), ["Uranus"])).toMatchObject({ status: "draft" });
    expect(judgeAnswer(answered("Uranus", false), ["Uranus"]).draftReason).toContain("not confident");
    expect(judgeAnswer({ kind: "refused" }, ["Uranus"]).draftReason).toContain("declined");
  });
});

describe("judgeFact", () => {
  it("keeps a fact only when it is judged true with confidence", () => {
    expect(judgeFact("f", judged(true, true))).toEqual({ whyFact: "f" });
  });
  it("drops it otherwise", () => {
    for (const reply of [judged(true, false), judged(false, true), { kind: "refused" as const }]) {
      const result = judgeFact("f", reply);
      expect(result.whyFact).toBeNull();
      expect(result.factDropped).toBeTruthy();
    }
  });
});
