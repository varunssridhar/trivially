import { and, asc, eq } from "drizzle-orm";
import { schema, type Database } from "../db";
import type { GameContext } from "./context";
import { isDateString, newYorkDate } from "./dates";
import { GameError, isUuid } from "./errors";
import { toQuestionPayload, type QuestionPayload } from "./question-payload";

export interface StartedRound {
  roundId: string;
  /** False when the player already had this round. */
  created: boolean;
  questions: QuestionPayload[];
}

export interface RoundResult {
  position: number;
  correct: boolean;
}

export type RoundState =
  | { status: "not_started" }
  | { status: "in_progress"; roundId: string; nextPosition: number; total: number; results: RoundResult[] }
  | { status: "done"; roundId: string; score: number; total: number; results: RoundResult[] };

const { rounds, roundQuestions, questions, answers, dailySetQuestions, seenQuestions, players } = schema;

export async function findDailyRound(db: Database, playerId: string, date: string) {
  if (!isUuid(playerId)) return undefined;
  const [round] = await db
    .select({ id: rounds.id })
    .from(rounds)
    .where(and(eq(rounds.playerId, playerId), eq(rounds.type, "daily"), eq(rounds.dailyDate, date)));
  return round;
}

/** The round's questions as payloads. Selects only what a payload carries, never an answer column. */
async function loadPayloads(db: Database, roundId: string): Promise<QuestionPayload[]> {
  const rows = await db
    .select({
      position: roundQuestions.position,
      text: questions.text,
      category: questions.category,
      difficultyEstimate: questions.difficultyEstimate,
    })
    .from(roundQuestions)
    .innerJoin(questions, eq(questions.id, roundQuestions.questionId))
    .where(eq(roundQuestions.roundId, roundId))
    .orderBy(asc(roundQuestions.position));
  return rows.map((r) => toQuestionPayload(r, r.position));
}

/**
 * Start (or resume) the player's Daily 5 for `date`. Idempotent: one daily round per player per
 * date. Only today's New York date can be started; a round already started stays reachable.
 * The questions are copied from the day's set, and recorded in seen_questions.
 */
export async function startDailyRound(ctx: GameContext, playerId: string, date: string): Promise<StartedRound> {
  if (!isDateString(date)) throw new GameError("invalid_date", `"${date}" is not a YYYY-MM-DD date`);
  const existing = await findDailyRound(ctx.db, playerId, date);
  if (existing) return { roundId: existing.id, created: false, questions: await loadPayloads(ctx.db, existing.id) };

  if (!isUuid(playerId)) throw new GameError("player_not_found", "No such player");
  const [player] = await ctx.db.select({ id: players.id }).from(players).where(eq(players.id, playerId));
  if (!player) throw new GameError("player_not_found", "No such player");
  if (date !== newYorkDate(ctx.now())) throw new GameError("not_today", `Only today's Daily 5 can be started (${date})`);

  const roundId = await ctx.db.transaction(async (tx) => {
    const set = await tx
      .select({ position: dailySetQuestions.position, questionId: dailySetQuestions.questionId })
      .from(dailySetQuestions)
      .where(eq(dailySetQuestions.date, date))
      .orderBy(asc(dailySetQuestions.position));
    if (set.length === 0) throw new GameError("no_set", `No Daily 5 is scheduled for ${date}`);
    const [round] = await tx
      .insert(rounds)
      .values({ playerId, type: "daily", dailyDate: date })
      .onConflictDoNothing()
      .returning({ id: rounds.id });
    if (!round) return undefined; // another request for the same player and date got there first
    await tx.insert(roundQuestions).values(set.map((s) => ({ roundId: round.id, position: s.position, questionId: s.questionId })));
    await tx.insert(seenQuestions).values(set.map((s) => ({ playerId, questionId: s.questionId }))).onConflictDoNothing();
    return round.id;
  });

  const id = roundId ?? (await findDailyRound(ctx.db, playerId, date))!.id;
  return { roundId: id, created: roundId !== undefined, questions: await loadPayloads(ctx.db, id) };
}

/** Where the player is in the day's Daily 5. Drives the three home-screen states. */
export async function getRoundState(ctx: GameContext, playerId: string, date: string): Promise<RoundState> {
  if (!isDateString(date)) throw new GameError("invalid_date", `"${date}" is not a YYYY-MM-DD date`);
  const round = await findDailyRound(ctx.db, playerId, date);
  if (!round) return { status: "not_started" };

  const total = (
    await ctx.db.select({ position: roundQuestions.position }).from(roundQuestions).where(eq(roundQuestions.roundId, round.id))
  ).length;
  const results = await ctx.db
    .select({ position: roundQuestions.position, correct: answers.correct })
    .from(answers)
    .innerJoin(
      roundQuestions,
      and(eq(roundQuestions.roundId, answers.roundId), eq(roundQuestions.questionId, answers.questionId)),
    )
    .where(eq(answers.roundId, round.id))
    .orderBy(asc(roundQuestions.position));

  if (results.length < total) {
    return { status: "in_progress", roundId: round.id, nextPosition: results.length + 1, total, results };
  }
  return { status: "done", roundId: round.id, score: results.filter((r) => r.correct).length, total, results };
}
