import { and, eq, sql } from "drizzle-orm";
import { schema } from "../db";
import type { GameContext } from "./context";
import { GameError, isUuid } from "./errors";

const MAX_REASON_LENGTH = 500;

/**
 * A player says a question in their round is wrong or unfair. One flag per player and question:
 * a repeat updates the existing row (keeping the old reason when the new one is empty).
 */
export async function flagQuestion(
  ctx: GameContext,
  playerId: string,
  roundId: string,
  position: number,
  reason?: string,
): Promise<{ flagged: true }> {
  if (!isUuid(playerId) || !isUuid(roundId)) throw new GameError("round_not_found", "No such round");
  const [slot] = await ctx.db
    .select({ questionId: schema.roundQuestions.questionId })
    .from(schema.rounds)
    .innerJoin(schema.roundQuestions, eq(schema.roundQuestions.roundId, schema.rounds.id))
    .where(
      and(
        eq(schema.rounds.id, roundId),
        eq(schema.rounds.playerId, playerId),
        eq(schema.roundQuestions.position, position),
      ),
    );
  if (!slot) {
    const [round] = await ctx.db
      .select({ id: schema.rounds.id })
      .from(schema.rounds)
      .where(and(eq(schema.rounds.id, roundId), eq(schema.rounds.playerId, playerId)));
    throw new GameError(round ? "no_such_position" : "round_not_found", round ? `No question ${position} in this round` : "No such round");
  }

  const text = reason?.trim().slice(0, MAX_REASON_LENGTH) || null;
  await ctx.db
    .insert(schema.questionFlags)
    .values({ questionId: slot.questionId, playerId, reason: text })
    .onConflictDoUpdate({
      target: [schema.questionFlags.questionId, schema.questionFlags.playerId],
      set: { reason: sql`coalesce(excluded.reason, ${schema.questionFlags.reason})` },
    });
  return { flagged: true };
}
