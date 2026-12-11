import { and, asc, count, eq } from "drizzle-orm";
import { schema } from "../db";
import type { GameContext } from "./context";
import { GameError, isUuid } from "./errors";
import { toQuestionPayload, type QuestionPayload } from "./question-payload";
import { nextStreak } from "./streaks";

export interface SubmitResult {
  position: number;
  correct: boolean;
  /** One line for the player. */
  reason: string;
  /** The answer reveal: only ever returned here, after the answer is recorded. */
  canonicalAnswer: string;
  whyFact: string | null;
  /** True when this was the last question of the round. */
  done: boolean;
  /** The question that comes next, with no answer fields. Absent when done. */
  nextQuestion?: QuestionPayload;
  /** Only when done. */
  score?: number;
  streak?: { current: number; longest: number };
}

const { rounds, roundQuestions, questions, answers, gradingLog, streaks } = schema;

/** Longer than any real answer; the grader rejects over 200 characters anyway. */
const MAX_STORED_ANSWER = 2000;

/**
 * Answer the next unanswered question of a round. Grades it, records the answer and the grading
 * decision, reveals the answer, and on the last question updates the streak.
 */
export async function submitAnswer(
  ctx: GameContext,
  playerId: string,
  roundId: string,
  position: number,
  answer: string,
): Promise<SubmitResult> {
  if (!isUuid(playerId) || !isUuid(roundId)) throw new GameError("round_not_found", "No such round");
  const [round] = await ctx.db
    .select()
    .from(rounds)
    .where(and(eq(rounds.id, roundId), eq(rounds.playerId, playerId)));
  if (!round) throw new GameError("round_not_found", "No such round");

  const slots = await ctx.db
    .select({ position: roundQuestions.position, question: questions })
    .from(roundQuestions)
    .innerJoin(questions, eq(questions.id, roundQuestions.questionId))
    .where(eq(roundQuestions.roundId, roundId))
    .orderBy(asc(roundQuestions.position));
  const total = slots.length;
  const slot = slots.find((s) => s.position === position);
  if (!slot) throw new GameError("no_such_position", `No question ${position} in this round`);

  const [{ n: answered } = { n: 0 }] = await ctx.db.select({ n: count() }).from(answers).where(eq(answers.roundId, roundId));
  if (position <= answered) throw new GameError("already_answered", `Question ${position} is already answered`);
  if (position > answered + 1) throw new GameError("out_of_order", `Question ${answered + 1} comes next`);

  const text = answer.slice(0, MAX_STORED_ANSWER);
  const q = slot.question;
  // Grade outside the transaction: the LLM can take seconds and must not hold a connection open.
  const ruling = await ctx.grade({
    question: q.text,
    canonical: q.canonicalAnswer,
    accepted: q.acceptedAnswers,
    answer: text,
  });

  return ctx.db.transaction(async (tx) => {
    const [{ n: now } = { n: 0 }] = await tx.select({ n: count() }).from(answers).where(eq(answers.roundId, roundId));
    if (now !== position - 1) {
      throw new GameError(now >= position ? "already_answered" : "out_of_order", "The round moved on");
    }
    const [row] = await tx
      .insert(answers)
      .values({ roundId, questionId: q.id, answerText: text, correct: ruling.correct })
      .onConflictDoNothing()
      .returning({ id: answers.id });
    if (!row) throw new GameError("already_answered", `Question ${position} is already answered`);

    await tx.insert(gradingLog).values({
      answerId: row.id,
      questionId: q.id,
      answerText: text,
      correct: ruling.correct,
      reason: ruling.reason,
      method: ruling.method,
      model: ruling.model ?? null,
      llmError: ruling.llmError ?? false,
    });

    const base = { position, correct: ruling.correct, reason: ruling.reason, canonicalAnswer: q.canonicalAnswer, whyFact: q.whyFact };
    if (position < total) {
      const next = slots.find((s) => s.position === position + 1)!;
      return { ...base, done: false, nextQuestion: toQuestionPayload(next.question, next.position) };
    }

    const [{ n: score } = { n: 0 }] = await tx
      .select({ n: count() })
      .from(answers)
      .where(and(eq(answers.roundId, roundId), eq(answers.correct, true)));
    let streak: { current: number; longest: number } | undefined;
    if (round.type === "daily" && round.dailyDate) {
      const [prev] = await tx.select().from(streaks).where(eq(streaks.playerId, playerId)).for("update");
      const next = nextStreak(prev ? { current: prev.current, longest: prev.longest, lastPlayedDate: prev.lastPlayedDate } : null, round.dailyDate);
      await tx
        .insert(streaks)
        .values({ playerId, current: next.current, longest: next.longest, lastPlayedDate: next.lastPlayedDate })
        .onConflictDoUpdate({
          target: streaks.playerId,
          set: { current: next.current, longest: next.longest, lastPlayedDate: next.lastPlayedDate, updatedAt: new Date() },
        });
      streak = { current: next.current, longest: next.longest };
    }
    return { ...base, done: true, score, ...(streak ? { streak } : {}) };
  });
}
