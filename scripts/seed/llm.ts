import { z } from "zod";
import { askJson } from "../lib/claude";
import { uniqueAnswers } from "../../src/grader/normalize";
import type { Candidate, SkipReason } from "./types";

export const REWRITE_MODEL = process.env.SEED_MODEL ?? "claude-sonnet-5-5";

export const RewriteSchema = z.object({
  verdict: z.enum(["ok", "skip"]),
  skip_reason: z.enum([
    "none",
    "needs_choices",
    "ambiguous",
    "multiple_valid",
    "disputed_answer",
    "time_sensitive",
    "dull",
  ]),
  question: z.string(),
  canonical_answer: z.string(),
  accepted_answers: z.array(z.string()),
  difficulty: z.enum(["easy", "medium", "hard", "expert"]),
  why_fact: z.string(),
  note: z.string(),
});

const REWRITE_SYSTEM = `You convert multiple-choice trivia questions into standalone, single-answer questions for a game where players TYPE their answer with no choices shown. You get the source question, its correct answer, and the original wrong choices.

First decide whether the question can be kept. Set verdict "skip" and the matching skip_reason if:
- needs_choices: it still depends on the choices after rewording (for example "which is NOT...", or it compares options that only appear in the choices).
- ambiguous: it is underspecified without choices: several reasonable readings, or the answer is not one specific thing.
- multiple_valid: more than one answer is correct for the question as you would write it. This includes the case where one of the original wrong choices would also be a correct answer.
- disputed_answer: you doubt that the stated correct answer is right: it looks factually wrong, outdated, or contested by credible sources.
- time_sensitive: the answer changes over time (current records, "latest", "currently", "newest").
- dull: rote recall with no interesting hook: nothing surprising to learn and nothing fun to work out (for example "What is the chemical symbol for tin?").
  - Calculations and homework-style problems are always dull.
  - A question whose answer is a number, count or age is dull unless the number itself is surprising or delightful (4 bits being a "nibble" is fine, because of the pun).
  - Easy is not dull. Well-known classics such as "What is the capital of South Korea?" are good questions: keep them.
Prefer skipping over guessing. A skipped question costs nothing; a wrong or unfair one costs player trust.

If you keep it (verdict "ok", skip_reason "none"):
- question: standalone, clear, with exactly one specific answer. Keep the original wording where you can. Fix typos, grammar and punctuation, and add only the detail needed to make the answer unique (for example "In what year...", "Which US state..."). Never mention choices.
- No hints: the question must not contain the answer, part of it, or words that echo it (same root, a form of the same word, or an obvious pun on it). Reword even if the source question does this. For example, if the answer is "Gimli Glider", do not write that the plane "glided".
- canonical_answer: the best form of the correct answer, in the shortest natural form (fix capitalization and typos).
- accepted_answers: 1 to 6 answers a player might reasonably type that are fully correct. The first must be canonical_answer. Every alternate must be a true variant of the canonical answer, meaning exactly the same thing: never a broader, narrower or adjacent answer ("Nuts and seeds" is wrong when the answer is "Nuts"). Add alternates only when they are natural: spelling variants, common abbreviations or full forms, with or without "the", a surname alone when it identifies a person unambiguously, numerals versus words, alternate transliterations. When there is only one natural form, return just the canonical answer. Never add any of the wrong choices.
- difficulty: the share of adults who would get YOUR rewritten question right, typing the answer from memory with no choices: easy = over 70%, medium = 40 to 70%, hard = 15 to 40%, expert = under 15%. Think about adults in general, not fans of the topic. source_difficulty is Open Trivia DB's label for the multiple-choice original: treat it as a hint only. Without choices a question is usually harder.
- why_fact: one sentence shown after the player answers: a surprising fact about the answer itself. A release year, a sales or translation figure, a general fact about the wider topic, or a restatement of the question or answer does not count. It must be well established, with no specific numbers or dates unless you are certain of them. If you have nothing that is both surprising and about the answer, return "": no fact is better than a flat one.

When you skip, set question, canonical_answer and why_fact to "", accepted_answers to [], and put one short sentence in note. When you keep a question, use note only to flag a concern; otherwise "".`;

export type RewriteResult =
  | {
      kind: "ok";
      question: string;
      canonicalAnswer: string;
      acceptedAnswers: string[];
      difficulty: 1 | 2 | 3 | 4;
      /** Not yet checked: the verify pass decides whether it is stored. */
      whyFact: string | null;
      note: string;
    }
  | { kind: "skip"; reason: SkipReason; note: string };

const DIFFICULTY = { easy: 1, medium: 2, hard: 3, expert: 4 } as const;

/** Turn the model output into a result, enforcing the 1 to 6 accepted answers rule ourselves. */
export function toRewriteResult(out: z.infer<typeof RewriteSchema>): RewriteResult {
  if (out.verdict === "skip") {
    const reason = out.skip_reason === "none" ? "invalid_output" : out.skip_reason;
    return { kind: "skip", reason, note: out.note };
  }
  const question = out.question.trim();
  const canonical = out.canonical_answer.trim();
  if (!question || !canonical) {
    return { kind: "skip", reason: "invalid_output", note: "empty question or answer" };
  }
  return {
    kind: "ok",
    question,
    canonicalAnswer: canonical,
    acceptedAnswers: uniqueAnswers(canonical, out.accepted_answers).slice(0, 6),
    difficulty: DIFFICULTY[out.difficulty],
    whyFact: out.why_fact.trim() || null,
    note: out.note,
  };
}

export async function rewriteQuestion(c: Candidate): Promise<RewriteResult> {
  const reply = await askJson({
    step: "rewrite",
    model: REWRITE_MODEL,
    system: REWRITE_SYSTEM,
    input: JSON.stringify({
      source_category: c.category,
      source_difficulty: c.difficultyHint,
      question: c.originalText,
      correct_answer: c.correctAnswer,
      wrong_choices: c.wrongAnswers,
    }),
    schema: RewriteSchema,
    maxTokens: 4000,
  });
  if (reply.kind === "refused") {
    return { kind: "skip", reason: "model_refused", note: "the model declined this request" };
  }
  if (reply.kind === "invalid") {
    return { kind: "skip", reason: "invalid_output", note: "output did not match the schema" };
  }
  return toRewriteResult(reply.value);
}
