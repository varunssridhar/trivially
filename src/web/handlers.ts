/**
 * What the server actions do. An action is a public endpoint, so its input is checked here and
 * the player always comes from the cookie, never from the request.
 */
import { z } from "zod";
import { GameError, type GameService } from "@/game";
import { PLAYER_COOKIE, playerCookieOptions, type CookieJar } from "./cookies";
import type { ActionResponse, SubmitResponse } from "./types";
import { finalView } from "./views";

const slot = z.object({ roundId: z.uuid(), position: z.int().min(1).max(10) });
const submission = slot.extend({ answer: z.string().max(2000) });

/** Create the player if needed, remember them, and start (or resume) today's round. */
export async function startRound(game: GameService, jar: CookieJar, secure: boolean): Promise<ActionResponse> {
  const { date, lineup } = await game.getTonight();
  if (!lineup) return { ok: false };
  const { playerId } = await game.getOrCreatePlayer(jar.get(PLAYER_COOKIE));
  jar.set(PLAYER_COOKIE, playerId, playerCookieOptions(secure));
  try {
    await game.startDailyRound(playerId, date);
  } catch (error) {
    if (error instanceof GameError) return { ok: false };
    throw error;
  }
  return { ok: true };
}

export async function submit(game: GameService, jar: CookieJar, input: unknown, now: Date): Promise<SubmitResponse> {
  const playerId = jar.get(PLAYER_COOKIE);
  const parsed = submission.safeParse(input);
  if (!playerId || !parsed.success) return { ok: false, error: "stale" };
  const { roundId, position, answer } = parsed.data;

  let result;
  try {
    result = await game.submitAnswer(playerId, roundId, position, answer);
  } catch (error) {
    if (error instanceof GameError) return { ok: false, error: "stale" };
    console.error(error);
    return { ok: false, error: "failed" };
  }

  // The answer is recorded now, so a recap that fails to load mustn't lose the ruling.
  const final = result.done
    ? await game.getRoundRecap(playerId, roundId).then(
        (recap) => finalView(recap, now),
        (error: unknown) => (console.error(error), null),
      )
    : null;

  const { correct, reason, canonicalAnswer, whyFact } = result;
  return {
    ok: true,
    ruling: { position, correct, reason, canonicalAnswer, whyFact },
    next: result.nextQuestion ?? null,
    final,
  };
}

async function onAnsweredSlot(
  jar: CookieJar,
  input: unknown,
  action: (playerId: string, roundId: string, position: number) => Promise<unknown>,
): Promise<ActionResponse> {
  const playerId = jar.get(PLAYER_COOKIE);
  const parsed = slot.safeParse(input);
  if (!playerId || !parsed.success) return { ok: false };
  try {
    await action(playerId, parsed.data.roundId, parsed.data.position);
    return { ok: true };
  } catch (error) {
    if (!(error instanceof GameError)) console.error(error);
    return { ok: false };
  }
}

/** "Appeal the call". */
export const appeal = (game: GameService, jar: CookieJar, input: unknown) =>
  onAnsweredSlot(jar, input, (playerId, roundId, position) => game.appealRuling(playerId, roundId, position));

/** "Flag this question". */
export const flag = (game: GameService, jar: CookieJar, input: unknown) =>
  onAnsweredSlot(jar, input, (playerId, roundId, position) => game.flagQuestion(playerId, roundId, position, "flag"));
