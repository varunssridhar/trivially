import { and, eq } from "drizzle-orm";
import { schema } from "../db";
import type { GameContext } from "./context";
import { GameError, isUuid } from "./errors";

const MAX_NOTE_LENGTH = 500;

export interface AppealResult {
  /** "open" until someone upholds or denies it by hand in Supabase. */
  status: "open" | "upheld" | "denied";
  /** False when the player had already appealed this answer: the existing appeal is returned untouched. */
  created: boolean;
}

/**
 * A player disagrees with how an answer was graded. Only for a question they have answered, in
 * their own round, and idempotent per answer: a repeat returns the existing appeal and neither
 * adds a row nor changes its note. Upholding is done by hand in Supabase for now.
 */
export async function appealRuling(
  ctx: GameContext,
  playerId: string,
  roundId: string,
  position: number,
  note?: string,
): Promise<AppealResult> {
  if (!isUuid(playerId) || !isUuid(roundId)) throw new GameError("round_not_found", "No such round");
  const { rounds, roundQuestions, answers, appeals } = schema;

  const [round] = await ctx.db
    .select({ id: rounds.id })
    .from(rounds)
    .where(and(eq(rounds.id, roundId), eq(rounds.playerId, playerId)));
  if (!round) throw new GameError("round_not_found", "No such round");

  const [slot] = await ctx.db
    .select({ questionId: roundQuestions.questionId })
    .from(roundQuestions)
    .where(and(eq(roundQuestions.roundId, roundId), eq(roundQuestions.position, position)));
  if (!slot) throw new GameError("no_such_position", `No question ${position} in this round`);

  const [answer] = await ctx.db
    .select({ id: answers.id })
    .from(answers)
    .where(and(eq(answers.roundId, roundId), eq(answers.questionId, slot.questionId)));
  if (!answer) throw new GameError("not_answered", `Question ${position} hasn't been answered yet`);

  const [row] = await ctx.db
    .insert(appeals)
    .values({ answerId: answer.id, playerId, note: note?.trim().slice(0, MAX_NOTE_LENGTH) || null })
    .onConflictDoNothing()
    .returning({ status: appeals.status });
  if (row) return { status: row.status, created: true };

  const [existing] = await ctx.db.select({ status: appeals.status }).from(appeals).where(eq(appeals.answerId, answer.id));
  return { status: existing!.status, created: false };
}
