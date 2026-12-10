/**
 * The verify pass, shared by the seed and the pack import. Two separate calls:
 *  1. a second model answers the question without seeing the accepted answers;
 *  2. it then judges the why_fact. This is its own call because the fact is about the
 *     answer, and showing it in call 1 would give the answer away.
 */
import { z } from "zod";
import { askJson, type Reply } from "./claude";
import { matchesAny } from "../../src/grader/normalize";

export const VERIFY_MODEL = process.env.VERIFY_MODEL ?? "claude-opus-5-5";

const AnswerSchema = z.object({ answer: z.string(), confident: z.boolean() });
const FactSchema = z.object({ is_true: z.boolean(), confident: z.boolean(), problem: z.string() });

const ANSWER_SYSTEM = `You are a trivia expert answering a question that has no answer choices. Reply with the shortest correct answer: a name, number, term or short phrase, with no explanation. If you are not sure of the answer, or the question cannot be answered as written, give your best guess and set confident to false.`;

const FACT_SYSTEM = `You are fact-checking one sentence that players see after answering a trivia question. Judge only whether the sentence is true. Check every claim in it, including numbers, dates, names and superlatives. Set confident to false if you cannot be sure of every claim. If there is a problem, say what it is in one short sentence; otherwise "".`;

export interface VerifyInput {
  question: string;
  canonicalAnswer: string;
  acceptedAnswers: string[];
  whyFact: string | null;
  /** The date a time-sensitive question is true as of. */
  asOf?: string | null;
}

export interface Verdict {
  status: "approved" | "draft";
  /** Why a question stayed a draft. */
  draftReason?: string;
  verifierAnswer: string;
  /** Null when there was no fact, or the verifier could not confirm it. */
  whyFact: string | null;
  /** Set when a fact was dropped, saying why. */
  factDropped?: string;
}

/**
 * The verifier often adds a gloss in brackets ("England (United Kingdom)"), so also try
 * the answer without it. A bracket offering an alternative ("(or Neptune)") is a hedge,
 * not a gloss, and stays.
 */
function matchesWithoutGloss(answer: string, accepted: string[]): boolean {
  return matchesAny(answer, accepted) || matchesAny(answer.replace(/\((?![^()]*\bor\b)[^()]*\)/gi, " "), accepted);
}

export function judgeAnswer(
  reply: Reply<z.infer<typeof AnswerSchema>>,
  accepted: string[],
): Pick<Verdict, "status" | "draftReason" | "verifierAnswer"> {
  if (reply.kind !== "ok") {
    const why = reply.kind === "refused" ? "verifier declined" : "verifier output did not match the schema";
    return { status: "draft", draftReason: why, verifierAnswer: "" };
  }
  const { answer, confident } = reply.value;
  if (!confident) {
    return { status: "draft", draftReason: `verifier was not confident (answered "${answer}")`, verifierAnswer: answer };
  }
  if (!matchesWithoutGloss(answer, accepted)) {
    return {
      status: "draft",
      draftReason: `verifier answered "${answer}", which is not in the accepted answers`,
      verifierAnswer: answer,
    };
  }
  return { status: "approved", verifierAnswer: answer };
}

/** A fact is kept only when the verifier says it is true and is confident about it. */
export function judgeFact(
  fact: string,
  reply: Reply<z.infer<typeof FactSchema>>,
): Pick<Verdict, "whyFact" | "factDropped"> {
  if (reply.kind !== "ok") return { whyFact: null, factDropped: "verifier gave no judgment" };
  const { is_true, confident, problem } = reply.value;
  if (is_true && confident) return { whyFact: fact };
  return { whyFact: null, factDropped: problem || (is_true ? "verifier was not confident" : "judged false") };
}

export async function verify(input: VerifyInput): Promise<Verdict> {
  const asOf = input.asOf ? `Answer as of ${input.asOf}.\n` : "";
  const answer = judgeAnswer(
    await askJson({
      step: "verify",
      model: VERIFY_MODEL,
      system: ANSWER_SYSTEM,
      input: `${asOf}${input.question}`,
      schema: AnswerSchema,
      maxTokens: 4000,
    }),
    input.acceptedAnswers,
  );
  if (!input.whyFact) return { ...answer, whyFact: null };
  const fact = judgeFact(
    input.whyFact,
    await askJson({
      step: "factcheck",
      model: VERIFY_MODEL,
      system: FACT_SYSTEM,
      input: JSON.stringify({
        question: input.question,
        answer: input.canonicalAnswer,
        sentence: input.whyFact,
        as_of: input.asOf ?? undefined,
      }),
      schema: FactSchema,
      maxTokens: 4000,
    }),
  );
  return { ...answer, ...fact };
}
