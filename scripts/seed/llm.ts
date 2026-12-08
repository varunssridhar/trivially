import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { normalizeAnswer } from "./normalize";
import type { Candidate, SkipReason } from "./types";

export const REWRITE_MODEL = process.env.SEED_MODEL ?? "claude-sonnet-5-5";
export const VERIFY_MODEL = process.env.VERIFY_MODEL ?? "claude-opus-5-5";

export const usage = new Map<string, { input: number; output: number }>();
function addUsage(model: string, u: { input_tokens: number; output_tokens: number }) {
  const t = usage.get(model) ?? { input: 0, output: 0 };
  t.input += u.input_tokens;
  t.output += u.output_tokens;
  usage.set(model, t);
}

let client: Anthropic | undefined;
function getClient(): Anthropic {
  // Reads ANTHROPIC_API_KEY (or an `ant auth login` profile) from the environment.
  client ??= new Anthropic({ maxRetries: 4 });
  return client;
}

// ---------------------------------------------------------------- rewrite

export const RewriteSchema = z.object({
  verdict: z.enum(["ok", "skip"]),
  skip_reason: z.enum([
    "none",
    "needs_choices",
    "ambiguous",
    "multiple_valid",
    "disputed_answer",
    "time_sensitive",
  ]),
  question: z.string(),
  canonical_answer: z.string(),
  accepted_answers: z.array(z.string()),
  difficulty: z.enum(["easy", "medium", "hard", "expert"]),
  note: z.string(),
});

const REWRITE_SYSTEM = `You convert multiple-choice trivia questions into standalone, single-answer questions for a game where players TYPE their answer with no choices shown. You get the source question, its correct answer, and the original wrong choices.

First decide whether the question can be kept. Set verdict "skip" and the matching skip_reason if:
- needs_choices: it still depends on the choices after rewording (for example "which is NOT...", or it compares options that only appear in the choices).
- ambiguous: it is underspecified without choices: several reasonable readings, or the answer is not one specific thing.
- multiple_valid: more than one answer is correct for the question as you would write it. This includes the case where one of the original wrong choices would also be a correct answer.
- disputed_answer: you doubt that the stated correct answer is right: it looks factually wrong, outdated, or contested by credible sources.
- time_sensitive: the answer changes over time (current records, "latest", "currently", "newest").
Prefer skipping over guessing. A skipped question costs nothing; a wrong or unfair one costs player trust.

If you keep it (verdict "ok", skip_reason "none"):
- question: standalone, clear, with exactly one specific answer. Keep the original wording where you can. Fix typos, grammar and punctuation, and add only the detail needed to make the answer unique (for example "In what year...", "Which US state..."). Never include the answer or part of it, and never mention choices.
- canonical_answer: the best form of the correct answer, in the shortest natural form (fix capitalization and typos).
- accepted_answers: 1 to 6 answers a player might reasonably type that are fully correct. The first must be canonical_answer. Add alternates only when they are natural: spelling variants, common abbreviations or full forms, with or without "the", a surname alone when it identifies a person unambiguously, numerals versus words, alternate transliterations. When there is only one natural form, return just the canonical answer. Never add looser answers that would also match something else, and never add any of the wrong choices.
- difficulty: how hard this is for an average adult answering from memory with no choices: easy (most people know it), medium (many know it), hard (few know it), expert (very few know it). The source's easy/medium/hard label is only a hint; removing the choices usually makes a question harder.

When you skip, set question and canonical_answer to "", accepted_answers to [], and put one short sentence in note. When you keep a question, use note only to flag a concern; otherwise "".`;

export type RewriteResult =
  | {
      kind: "ok";
      question: string;
      canonicalAnswer: string;
      acceptedAnswers: string[];
      difficulty: 1 | 2 | 3 | 4;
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
  const seen = new Set<string>();
  const accepted: string[] = [];
  for (const a of [canonical, ...out.accepted_answers.map((x) => x.trim())]) {
    const key = normalizeAnswer(a);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    accepted.push(a);
  }
  return {
    kind: "ok",
    question,
    canonicalAnswer: canonical,
    acceptedAnswers: accepted.slice(0, 6),
    difficulty: DIFFICULTY[out.difficulty],
    note: out.note,
  };
}

async function cached<T>(dir: string, model: string, id: string, compute: () => Promise<T>): Promise<T> {
  const file = path.resolve("data/cache", dir, model, `${id}.json`);
  if (existsSync(file)) return JSON.parse(await readFile(file, "utf8")) as T;
  const value = await compute();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(value, null, 2));
  return value;
}

export function rewriteQuestion(c: Candidate): Promise<RewriteResult> {
  return cached("rewrite", REWRITE_MODEL, c.sourceId, async () => {
    const res = await getClient().messages.parse({
      model: REWRITE_MODEL,
      max_tokens: 4000,
      system: REWRITE_SYSTEM,
      output_config: { format: zodOutputFormat(RewriteSchema), effort: "medium" },
      messages: [
        {
          role: "user",
          content: JSON.stringify({
            source_category: c.category,
            source_difficulty: c.difficultyHint,
            question: c.originalText,
            correct_answer: c.correctAnswer,
            wrong_choices: c.wrongAnswers,
          }),
        },
      ],
    });
    addUsage(REWRITE_MODEL, res.usage);
    if (res.stop_reason === "refusal") {
      return { kind: "skip", reason: "model_refused", note: "the model declined this request" } as RewriteResult;
    }
    if (!res.parsed_output) {
      return { kind: "skip", reason: "invalid_output", note: "output did not match the schema" } as RewriteResult;
    }
    return toRewriteResult(res.parsed_output);
  });
}

// ----------------------------------------------------------------- verify

const VerifySchema = z.object({
  answer: z.string(),
  confident: z.boolean(),
});

const VERIFY_SYSTEM = `You are a trivia expert answering a question that has no answer choices. Reply with the shortest correct answer: a name, number, term or short phrase, with no explanation. If you are not sure of the answer, or the question cannot be answered as written, give your best guess and set confident to false.`;

export interface VerifyResult {
  answer: string;
  confident: boolean;
  /** Set when the verifier gave no usable answer (refusal or bad output). */
  problem?: string;
}

/** A second model answers the rewritten question on its own, without seeing the accepted answers. */
export function verifyQuestion(sourceId: string, question: string): Promise<VerifyResult> {
  return cached("verify", VERIFY_MODEL, sourceId, async () => {
    const res = await getClient().messages.parse({
      model: VERIFY_MODEL,
      max_tokens: 2000,
      system: VERIFY_SYSTEM,
      output_config: { format: zodOutputFormat(VerifySchema), effort: "medium" },
      messages: [{ role: "user", content: question }],
    });
    addUsage(VERIFY_MODEL, res.usage);
    if (res.stop_reason === "refusal") {
      return { answer: "", confident: false, problem: "verifier declined" } as VerifyResult;
    }
    if (!res.parsed_output) {
      return { answer: "", confident: false, problem: "verifier output did not match the schema" } as VerifyResult;
    }
    return res.parsed_output as VerifyResult;
  });
}

export { Anthropic };
