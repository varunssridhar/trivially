/**
 * The game service. It knows nothing about channels: the web app (and later SMS and Telegram)
 * are thin adapters that call these functions. Nothing here returns an answer field before the
 * question is answered; the reveal comes only from `submitAnswer`.
 */
import { gradeAnswer } from "../grader";
import { appealRuling } from "./appeals";
import { submitAnswer } from "./answers";
import type { GameContext, GameDeps } from "./context";
import { flagQuestion } from "./flags";
import { getOrCreatePlayer } from "./players";
import { getRoundState, startDailyRound } from "./rounds";
import { scheduleDailySets, type ScheduleOptions } from "./schedule";

export { GameError, type GameErrorCode } from "./errors";
export { addDays, newYorkDate } from "./dates";
export type { GameDeps } from "./context";
export type { QuestionPayload } from "./question-payload";
export type { RoundState, StartedRound } from "./rounds";
export type { PlannedPick, PlannedSet, ScheduleOptions, ScheduleResult } from "./schedule";
export type { SubmitResult } from "./answers";
export type { AppealResult } from "./appeals";

export function createGameService(deps: GameDeps) {
  const ctx: GameContext = {
    grade: gradeAnswer,
    now: () => new Date(),
    random: Math.random,
    warn: (message) => console.warn(message),
    ...deps,
  };
  return {
    getOrCreatePlayer: (anonymousId?: string | null) => getOrCreatePlayer(ctx, anonymousId),
    scheduleDailySets: (fromDate: string, days?: number, options?: ScheduleOptions) =>
      scheduleDailySets(ctx, fromDate, days, options),
    startDailyRound: (playerId: string, date: string) => startDailyRound(ctx, playerId, date),
    getRoundState: (playerId: string, date: string) => getRoundState(ctx, playerId, date),
    submitAnswer: (playerId: string, roundId: string, position: number, answer: string) =>
      submitAnswer(ctx, playerId, roundId, position, answer),
    appealRuling: (playerId: string, roundId: string, position: number, note?: string) =>
      appealRuling(ctx, playerId, roundId, position, note),
    flagQuestion: (playerId: string, roundId: string, position: number, reason?: string) =>
      flagQuestion(ctx, playerId, roundId, position, reason),
  };
}

export type GameService = ReturnType<typeof createGameService>;
