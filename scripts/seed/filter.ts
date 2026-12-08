import type { OpenTdbQuestion } from "./types";

export type FilterReason =
  | "true_false"
  | "refers_to_choices"
  | "choice_marker_answer";

/**
 * Phrases that only make sense when the answer choices are on screen:
 * "Which of these...", "Of the following...", "Out of these four...".
 */
const REFERS_TO_CHOICES = /\b(of|out of) (these|the following)\b/i;

/**
 * Wrong or right answers that are themselves choice markers, like "None of the Above".
 * Bare "None" is deliberately not matched: it can be a real answer.
 */
const CHOICE_MARKER_ANSWER = /^\W*(all|none|neither|both) of (the|these|them|those)\b/i;

const TRUE_FALSE_ANSWERS = new Set(["true", "false"]);

/**
 * Returns why a question only works with its answer choices, or null if it can be
 * tried as a standalone question. This is a cheap first pass; the rewrite step
 * can still reject questions this misses (for example "Which ... is NOT ...?"
 * with no marker word).
 */
export function choiceOnlyReason(q: OpenTdbQuestion): FilterReason | null {
  const answers = [q.correct_answer, ...q.incorrect_answers];

  if (
    q.type === "boolean" ||
    answers.every((a) => TRUE_FALSE_ANSWERS.has(a.trim().toLowerCase())) ||
    /^\s*true or false\b/i.test(q.question)
  ) {
    return "true_false";
  }

  if (REFERS_TO_CHOICES.test(q.question)) {
    return "refers_to_choices";
  }

  if (answers.some((a) => CHOICE_MARKER_ANSWER.test(a))) {
    return "choice_marker_answer";
  }

  return null;
}
