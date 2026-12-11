/**
 * Read functions the screens need besides the round itself: tonight's lineup, the streak, and
 * the recap of a finished round.
 */
import { and, asc, eq, sql } from "drizzle-orm";
import { schema } from "../db";
import type { GameContext } from "./context";
import { addDays, newYorkDate } from "./dates";
import { GameError, isUuid } from "./errors";
import { toLineupSlot, type LineupSlot } from "./question-payload";

const { rounds, roundQuestions, questions, answers, dailySetQuestions, streaks } = schema;

export interface Tonight {
  /** Today in New York. */
  date: string;
  /** Null when no set is scheduled for today. */
  lineup: LineupSlot[] | null;
}

/**
 * Today's categories and difficulties, without starting a round. Only today: there is no date to
 * pass, so a later day's set can't be read ahead.
 */
export async function getTonight(ctx: GameContext): Promise<Tonight> {
  const date = newYorkDate(ctx.now());
  const rows = await ctx.db
    .select({
      position: dailySetQuestions.position,
      category: questions.category,
      difficultyEstimate: questions.difficultyEstimate,
    })
    .from(dailySetQuestions)
    .innerJoin(questions, eq(questions.id, dailySetQuestions.questionId))
    .where(eq(dailySetQuestions.date, date))
    .orderBy(asc(dailySetQuestions.position));
  return { date, lineup: rows.length === 0 ? null : rows.map((r) => toLineupSlot(r, r.position)) };
}

export interface Streak {
  current: number;
  longest: number;
}

/**
 * The streak as it stands today. The stored count only changes when a round is finished, so one
 * that has lapsed (nothing finished today or yesterday) reads as 0 here.
 */
export async function getStreak(ctx: GameContext, playerId: string): Promise<Streak> {
  if (!isUuid(playerId)) return { current: 0, longest: 0 };
  const [row] = await ctx.db.select().from(streaks).where(eq(streaks.playerId, playerId));
  if (!row) return { current: 0, longest: 0 };
  const alive = row.lastPlayedDate !== null && row.lastPlayedDate >= addDays(newYorkDate(ctx.now()), -1);
  return { current: alive ? row.current : 0, longest: row.longest };
}

/** How many players must have answered the last question before its success rate means anything. */
export const MIN_PLAYERS_FOR_STAT = 5;

export type RecapStat =
  /** Share of today's players who got the last question right. */
  | { kind: "last_question"; percent: number }
  /** Rounds this player has finished, shown while too few people have played today. */
  | { kind: "rounds_played"; count: number };

export interface RecapItem {
  position: number;
  text: string;
  category: string;
  difficulty: number;
  yourAnswer: string;
  correct: boolean;
  canonicalAnswer: string;
}

export interface RoundRecap {
  roundId: string;
  date: string;
  score: number;
  total: number;
  items: RecapItem[];
  streak: Streak;
  stat: RecapStat;
}

/**
 * A finished daily round, for the final score and the answer review. Besides `submitAnswer` this
 * is the only place a canonical answer leaves the game service, so it refuses a round that isn't
 * the player's or has an unanswered question.
 */
export async function getRoundRecap(ctx: GameContext, playerId: string, roundId: string): Promise<RoundRecap> {
  if (!isUuid(playerId) || !isUuid(roundId)) throw new GameError("round_not_found", "No such round");
  const [round] = await ctx.db
    .select({ date: rounds.dailyDate })
    .from(rounds)
    .where(and(eq(rounds.id, roundId), eq(rounds.playerId, playerId), eq(rounds.type, "daily")));
  if (!round?.date) throw new GameError("round_not_found", "No such round");

  // Count first, so the answer columns of an unfinished round are never even read.
  const slots = await ctx.db
    .select({ answered: answers.id, questionId: roundQuestions.questionId })
    .from(roundQuestions)
    .leftJoin(answers, and(eq(answers.roundId, roundQuestions.roundId), eq(answers.questionId, roundQuestions.questionId)))
    .where(eq(roundQuestions.roundId, roundId))
    .orderBy(asc(roundQuestions.position));
  if (slots.length === 0 || slots.some((s) => s.answered === null)) {
    throw new GameError("not_done", "This round isn't finished");
  }

  const rows = await ctx.db
    .select({
      position: roundQuestions.position,
      text: questions.text,
      category: questions.category,
      difficultyEstimate: questions.difficultyEstimate,
      canonicalAnswer: questions.canonicalAnswer,
      yourAnswer: answers.answerText,
      correct: answers.correct,
    })
    .from(roundQuestions)
    .innerJoin(questions, eq(questions.id, roundQuestions.questionId))
    .innerJoin(answers, and(eq(answers.roundId, roundQuestions.roundId), eq(answers.questionId, roundQuestions.questionId)))
    .where(eq(roundQuestions.roundId, roundId))
    .orderBy(asc(roundQuestions.position));

  const items = rows.map((r) => ({
    position: r.position,
    text: r.text,
    category: r.category,
    difficulty: r.difficultyEstimate,
    yourAnswer: r.yourAnswer,
    correct: r.correct,
    canonicalAnswer: r.canonicalAnswer,
  }));

  return {
    roundId,
    date: round.date,
    score: items.filter((i) => i.correct).length,
    total: items.length,
    items,
    streak: await getStreak(ctx, playerId),
    stat: await recapStat(ctx, playerId, round.date, slots.at(-1)!.questionId),
  };
}

async function recapStat(ctx: GameContext, playerId: string, date: string, lastQuestionId: string): Promise<RecapStat> {
  const [today] = await ctx.db
    .select({
      answered: sql<number>`count(*)`.mapWith(Number),
      right: sql<number>`count(*) filter (where ${answers.correct})`.mapWith(Number),
    })
    .from(answers)
    .innerJoin(rounds, eq(rounds.id, answers.roundId))
    .where(and(eq(rounds.type, "daily"), eq(rounds.dailyDate, date), eq(answers.questionId, lastQuestionId)));
  if (today && today.answered >= MIN_PLAYERS_FOR_STAT) {
    return { kind: "last_question", percent: Math.round((100 * today.right) / today.answered) };
  }

  const played = await ctx.db
    .select({ id: rounds.id })
    .from(rounds)
    .innerJoin(roundQuestions, eq(roundQuestions.roundId, rounds.id))
    .leftJoin(answers, and(eq(answers.roundId, roundQuestions.roundId), eq(answers.questionId, roundQuestions.questionId)))
    .where(and(eq(rounds.playerId, playerId), eq(rounds.type, "daily")))
    .groupBy(rounds.id)
    .having(sql`count(${answers.id}) = count(*)`);
  return { kind: "rounds_played", count: played.length };
}
