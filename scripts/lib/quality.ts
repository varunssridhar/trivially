/**
 * Mechanical checks on top of the verify pass, shared by the seed and the pack import.
 * A hit keeps the question as a draft for a human to look at. They catch only literal
 * cases: a hint in other words still gets through.
 */
import { normalizeAnswer } from "../../src/grader/normalize";
import type { Verdict } from "./verify";

/** Word overlap at which two questions with the same answer count as the same question. */
const REPEAT_OVERLAP = 0.6;

export interface BankQuestion {
  text: string;
  canonicalAnswer: string;
}

/** True when an accepted answer appears as whole words in the question. */
export function containsAnswer(question: string, accepted: readonly string[]): boolean {
  const q = ` ${normalizeAnswer(question)} `;
  return accepted.some((a) => {
    const n = normalizeAnswer(a);
    // A one-letter answer ("A", "E") matches ordinary words, so it can't be checked this way.
    return n.length > 1 && q.includes(` ${n} `);
  });
}

/** The question in the bank that this one repeats: same answer and mostly the same words. */
export function findRepeat(question: BankQuestion, bank: readonly BankQuestion[]): BankQuestion | undefined {
  const words = (s: string) => new Set(normalizeAnswer(s).split(" "));
  const answer = normalizeAnswer(question.canonicalAnswer);
  const mine = words(question.text);
  return bank.find((other) => {
    if (normalizeAnswer(other.canonicalAnswer) !== answer) return false;
    const theirs = words(other.text);
    const shared = [...mine].filter((w) => theirs.has(w)).length;
    return shared / (mine.size + theirs.size - shared) >= REPEAT_OVERLAP;
  });
}

/** Turn an approved verdict into a draft if a check fails. A draft keeps its first reason. */
export function applyQualityChecks(
  verdict: Verdict,
  question: BankQuestion & { acceptedAnswers: readonly string[] },
  bank: readonly BankQuestion[],
): Verdict {
  if (verdict.status === "draft") return verdict;
  if (containsAnswer(question.text, question.acceptedAnswers)) {
    return { ...verdict, status: "draft", draftReason: "the question contains its own answer" };
  }
  const repeat = findRepeat(question, bank);
  if (repeat) return { ...verdict, status: "draft", draftReason: `repeats "${repeat.text}"` };
  return verdict;
}
