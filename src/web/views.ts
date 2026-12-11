/**
 * What each screen is given. Pages pass these straight to the browser, so anything here is
 * public: no answer to an unanswered question may appear (src/web/safety.test.ts checks).
 */
import { newYorkDate, type GameService, type RoundRecap } from "@/game";
import { BULB_KEY_COOKIE, PLAYER_COOKIE, type CookieJar } from "./cookies";
import type { FinalView, HomeView, PlayView, ProgressRow } from "./types";

/** The at-risk note shows from 6 pm New York time. */
const AT_RISK_FROM_HOUR = 18;

const hourFormat = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" });

/** Milliseconds until the date changes in New York. A search, so daylight saving can't skew it. */
export function msToNextRound(now: Date): number {
  const today = newYorkDate(now);
  let before = now.getTime();
  let after = before + 26 * 60 * 60 * 1000;
  while (after - before > 500) {
    const middle = Math.floor((before + after) / 2);
    if (newYorkDate(new Date(middle)) === today) before = middle;
    else after = middle;
  }
  return after - now.getTime();
}

export async function homeView(game: GameService, jar: CookieJar, now: Date): Promise<HomeView> {
  const playerId = jar.get(PLAYER_COOKIE);
  const { date, lineup } = await game.getTonight();
  const state = playerId ? await game.getRoundState(playerId, date) : ({ status: "not_started" } as const);
  const streak = playerId ? (await game.getStreak(playerId)).current : 0;

  if (state.status === "done") {
    const results = state.results.map((r) => r.correct);
    return { kind: "done", streak, score: state.score, total: state.total, results, msToNextRound: msToNextRound(now) };
  }

  if (state.status === "in_progress") {
    // The round's own questions, for their categories; the text is dropped.
    const { questions } = await game.startDailyRound(playerId!, date);
    const rows: ProgressRow[] = questions.map(({ position, category, difficulty }) => {
      const result = state.results.find((r) => r.position === position);
      const upNext = position === state.nextPosition ? "current" : "upcoming";
      return { position, category, difficulty, state: result ? (result.correct ? "right" : "wrong") : upNext };
    });
    const late = Number(hourFormat.format(now)) >= AT_RISK_FROM_HOUR;
    return { kind: "in_progress", streak, answered: state.results.length, rows, streakAtRisk: late && streak > 0 };
  }

  if (!lineup) return { kind: "closed", streak };
  return { kind: "not_played", date, streak, lineup, showBulbKey: !jar.get(BULB_KEY_COOKIE) };
}

export function finalView(recap: RoundRecap, now: Date): FinalView {
  const { date, score, total, items, streak, stat } = recap;
  return { date, score, total, items, streak, stat, msToNextRound: msToNextRound(now) };
}

export async function playView(game: GameService, jar: CookieJar, now: Date): Promise<PlayView> {
  const playerId = jar.get(PLAYER_COOKIE);
  if (!playerId) return { kind: "home" };
  const date = newYorkDate(now);
  const state = await game.getRoundState(playerId, date);

  // A round is started by the Start button, never by visiting a page.
  if (state.status === "not_started") return { kind: "home" };
  if (state.status === "done") {
    return { kind: "final", final: finalView(await game.getRoundRecap(playerId, state.roundId), now) };
  }

  // Only the current question goes to the browser, not the ones after it.
  const { questions } = await game.startDailyRound(playerId, date);
  const question = questions.find((q) => q.position === state.nextPosition)!;
  return {
    kind: "question",
    roundId: state.roundId,
    total: state.total,
    results: state.results.map((r) => r.correct),
    question,
  };
}
