import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { schema, type Database } from "../db";
import { GameError, createGameService, type GameErrorCode, type GameService } from "./index";
import { addQuestions, bankSpecs, createTestDb, fakeGrade, seededRandom } from "./testing";

let db: Database;
let reset: () => Promise<void>;
let close: () => Promise<void>;
let clock: Date;
let game: GameService;

/** Noon in New York. */
const noon = (date: string) => new Date(`${date}T17:00:00Z`);

beforeAll(async () => ({ db, reset, close } = await createTestDb()), 60_000);
afterAll(async () => close());
beforeEach(async () => {
  await reset();
  clock = noon("2026-12-10");
  await addQuestions(db, bankSpecs());
  game = createGameService({ db, grade: fakeGrade, now: () => clock, random: seededRandom(1), warn: () => {} });
  await game.scheduleDailySets("2026-12-10", 4);
});

async function rejects(promise: Promise<unknown>, code: GameErrorCode) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(GameError);
  expect((error as GameError).code).toBe(code);
}

const newPlayer = async () => (await game.getOrCreatePlayer()).playerId;

const slotsOf = (roundId: string) =>
  db
    .select({ position: schema.roundQuestions.position, canonical: schema.questions.canonicalAnswer })
    .from(schema.roundQuestions)
    .innerJoin(schema.questions, eq(schema.questions.id, schema.roundQuestions.questionId))
    .where(eq(schema.roundQuestions.roundId, roundId))
    .orderBy(asc(schema.roundQuestions.position));

/** Play today's round, getting the positions in `wrong` wrong. */
async function play(playerId: string, wrong: number[] = []) {
  const date = clock.toISOString().slice(0, 10);
  const { roundId } = await game.startDailyRound(playerId, date);
  for (const slot of await slotsOf(roundId)) {
    await game.submitAnswer(playerId, roundId, slot.position, wrong.includes(slot.position) ? "nope" : slot.canonical);
  }
  return roundId;
}

describe("getTonight", () => {
  it("gives today's lineup as position, category and difficulty only, without starting a round", async () => {
    const tonight = await game.getTonight();
    expect(tonight.date).toBe("2026-12-10");
    expect(tonight.lineup!.map((s) => s.difficulty)).toEqual([1, 1, 2, 3, 4]);
    for (const slot of tonight.lineup!) expect(Object.keys(slot).sort()).toEqual(["category", "difficulty", "position"]);
    expect(await db.select().from(schema.rounds)).toHaveLength(0);
  });

  it("follows New York's date, and gives no lineup when none is scheduled", async () => {
    clock = new Date("2026-12-11T04:59:00Z"); // 11:59pm on the 10th
    expect((await game.getTonight()).date).toBe("2026-12-10");
    clock = noon("2026-12-20");
    expect(await game.getTonight()).toEqual({ date: "2026-12-20", lineup: null });
  });
});

describe("getStreak", () => {
  it("is zero for a new, unknown or malformed player", async () => {
    for (const id of [await newPlayer(), "00000000-0000-4000-8000-000000000000", "nope"]) {
      expect(await game.getStreak(id)).toEqual({ current: 0, longest: 0 });
    }
  });

  it("holds through the next day and lapses after that, keeping the longest", async () => {
    const playerId = await newPlayer();
    await play(playerId);
    clock = noon("2026-12-11");
    await play(playerId);
    expect(await game.getStreak(playerId)).toEqual({ current: 2, longest: 2 });
    clock = noon("2026-12-12");
    expect(await game.getStreak(playerId)).toEqual({ current: 2, longest: 2 });
    clock = noon("2026-12-13");
    expect(await game.getStreak(playerId)).toEqual({ current: 0, longest: 2 });
  });
});

describe("getRoundRecap", () => {
  it("refuses an unfinished round, another player's round and a bad id", async () => {
    const playerId = await newPlayer();
    const { roundId } = await game.startDailyRound(playerId, "2026-12-10");
    await rejects(game.getRoundRecap(playerId, roundId), "not_done");
    const slots = await slotsOf(roundId);
    for (const s of slots.slice(0, 4)) await game.submitAnswer(playerId, roundId, s.position, "nope");
    await rejects(game.getRoundRecap(playerId, roundId), "not_done");
    await game.submitAnswer(playerId, roundId, 5, "nope");
    await rejects(game.getRoundRecap(await newPlayer(), roundId), "round_not_found");
    await rejects(game.getRoundRecap(playerId, "nope"), "round_not_found");
  });

  it("returns the score, each answer next to the canonical one, and the streak", async () => {
    const playerId = await newPlayer();
    const roundId = await play(playerId, [2]);
    const slots = await slotsOf(roundId);
    const recap = await game.getRoundRecap(playerId, roundId);
    expect(recap).toMatchObject({ roundId, date: "2026-12-10", score: 4, total: 5, streak: { current: 1, longest: 1 } });
    expect(recap.items.map((i) => [i.position, i.correct, i.yourAnswer, i.canonicalAnswer])).toEqual(
      slots.map((s) => [s.position, s.position !== 2, s.position === 2 ? "nope" : s.canonical, s.canonical]),
    );
  });

  it("shows rounds played until 5 players have answered the last question, then its success rate", async () => {
    const first = await newPlayer();
    const roundId = await play(first);
    for (let i = 0; i < 3; i++) await play(await newPlayer(), [5]);
    expect((await game.getRoundRecap(first, roundId)).stat).toEqual({ kind: "rounds_played", count: 1 });
    await play(await newPlayer(), [5]);
    expect((await game.getRoundRecap(first, roundId)).stat).toEqual({ kind: "last_question", percent: 20 });
  });

  it("counts only finished rounds as played", async () => {
    const playerId = await newPlayer();
    await play(playerId);
    clock = noon("2026-12-11");
    await game.startDailyRound(playerId, "2026-12-11"); // left unfinished
    clock = noon("2026-12-12");
    const roundId = await play(playerId);
    expect((await game.getRoundRecap(playerId, roundId)).stat).toEqual({ kind: "rounds_played", count: 2 });
  });
});
