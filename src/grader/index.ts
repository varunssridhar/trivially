/**
 * The grader. Pure: no database, no logging. The game service logs every ruling to
 * `grading_log`, and records `llmError` so failures can be filtered from evals.
 *
 * Order of checks: nothing typed, then exact, then fuzzy, then "pass"-style answers, and
 * only then the LLM. Every ruling carries { correct, reason, method }.
 */
import { fuzzyMatch } from "./fuzzy";
import { createLlmJudge, graderModel, type Judge } from "./judge";
import { matchesAny, normalizeAnswer, uniqueAnswers } from "./normalize";

export { DEFAULT_GRADER_MODEL, createLlmJudge, graderModel } from "./judge";
export type { Judge, JudgeInput, JudgeVerdict } from "./judge";

export type GradeMethod = "exact" | "fuzzy" | "llm" | "skip";

export interface GradeInput {
  /** The question the player saw. Only the LLM step uses it, to tell what kind of answer is wanted. */
  question: string;
  canonical: string;
  accepted: readonly string[];
  answer: string;
}

export interface GradeResult {
  correct: boolean;
  /** One line, safe to show the player. */
  reason: string;
  method: GradeMethod;
  /** Set when the LLM ruled (or failed to). */
  model?: string;
  /** True when the LLM could not be reached or gave no usable ruling. */
  llmError?: true;
}

export interface GradeOptions {
  /** Replaces the LLM, for tests. */
  judge?: Judge;
  model?: string;
}

/** Longer than this can't be an answer, and isn't worth an LLM call. */
export const MAX_ANSWER_LENGTH = 200;

export const LLM_ERROR_REASON = "Couldn't check this one; appeal if you think you're right";

const PASS_PHRASES = new Set(
  [
    "pass", "skip", "idk", "dunno", "no idea", "not sure", "unsure", "i dont know", "i do not know",
    "dont know", "do not know", "i give up", "give up", "no clue", "i have no idea", "idc",
  ].map(normalizeAnswer),
);

let defaultJudge: Judge | undefined;

export async function gradeAnswer(input: GradeInput, options: GradeOptions = {}): Promise<GradeResult> {
  const typed = normalizeAnswer(input.answer);
  if (typed === "") return { correct: false, reason: "No answer given.", method: "skip" };
  if (input.answer.trim().length > MAX_ANSWER_LENGTH) {
    return { correct: false, reason: "That's too long to be an answer.", method: "skip" };
  }

  const accepted = uniqueAnswers(input.canonical, input.accepted);
  if (matchesAny(input.answer, accepted)) return { correct: true, reason: "That's right.", method: "exact" };

  const typoOf = fuzzyMatch(input.answer, accepted);
  if (typoOf) return { correct: true, reason: `Counted as a typo of "${typoOf}".`, method: "fuzzy" };

  if (PASS_PHRASES.has(typed)) return { correct: false, reason: "You passed on this one.", method: "skip" };

  const model = options.model ?? graderModel();
  try {
    const judge = options.judge ?? (defaultJudge ??= createLlmJudge());
    const verdict = await judge({ question: input.question, canonical: input.canonical, accepted, answer: input.answer });
    return { correct: verdict.correct, reason: verdict.reason, method: "llm", model };
  } catch {
    return { correct: false, reason: LLM_ERROR_REASON, method: "llm", model, llmError: true };
  }
}
