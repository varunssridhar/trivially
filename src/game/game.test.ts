import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { schema, type Database } from "../db";
import type { Grade } from "./context";
import { GameError, createGameService, type GameErrorCode } from "./index";
import { addQuestions, bankSpecs, createTestDb, fakeGrade, seededRandom, type QuestionSpec } from "./testing";

const { dailySetQuestions, dailySets, questions, rounds, roundQuestions, seenQuestions, answers, gradingLog, streaks, questionFlags, players, appeals } = schema;

let db: Database;
let reset: () => Promise<void>;
let close: () => Promise<void>;

// Instants. New York is UTC-5 in winter: noon there is 17:00Z, midnight is 05:00Z.
const noon = (date: string) => new Date(`${date}T17:00:00Z`);
let clock = noon("2026-12-10");
let grade: Grade = fakeGrade;

const service = () =>
  createGameService({ db, grade: (input) => grade(input), now: () => clock, random: seededRandom(7), warn: () => {} });

const rejects = async (promise: Promise<unknown>, code: GameErrorCode) => {
  const err = await promise.then(() => undefined, (e: unknown) => e);
  expect(err).toBeInstanceOf(GameError);
  expect((err as GameError).code).toBe(code);
};

beforeAll(async () => {
  ({ db, reset, close } = await createTestDb());
}, 60_000);
afterAll(async () => close());
beforeEach(async () => {
  await reset();
  clock = noon("2026-12-10");
  grade = fakeGrade;
});

/** Everything a round of a date holds, with answers, for assertions. */
async function roundAnswers(roundId: string) {
  return db
    .select({ position: roundQuestions.position, canonical: questions.canonicalAnswer, text: questions.text })
    .from(roundQuestions)
    .innerJoin(questions, eq(questions.id, roundQuestions.questionId))
    .where(eq(roundQuestions.roundId, roundId))
    .orderBy(asc(roundQuestions.position));
}

/** Start the day's round and answer all five questions (right ones when `correct`), with the clock at `at`. */
async function playDay(game: ReturnType<typeof service>, playerId: string, date: string, at: Date, correct = true) {
  clock = at;
  const { roundId } = await game.startDailyRound(playerId, date);
  let last;
  for (const slot of await roundAnswers(roundId)) {
    last = await game.submitAnswer(playerId, roundId, slot.position, correct ? slot.canonical : "wrong");
  }
  return { roundId, last: last! };
}

describe("getOrCreatePlayer", () => {
  it("creates a player without an id, finds one with a known id, and issues a fresh one for an unknown or malformed id", async () => {
    const game = service();
    const first = await game.getOrCreatePlayer();
    expect(first.created).toBe(true);
    expect(await game.getOrCreatePlayer(first.playerId)).toEqual({ playerId: first.playerId, created: false });
    const unknown = await game.getOrCreatePlayer("00000000-0000-4000-8000-000000000000");
    expect(unknown.created).toBe(true);
    expect(unknown.playerId).not.toBe("00000000-0000-4000-8000-000000000000");
    expect((await game.getOrCreatePlayer("not-a-uuid")).created).toBe(true);
    expect(await db.select().from(players)).toHaveLength(3);
  });
});

describe("scheduleDailySets", () => {
  beforeEach(async () => {
    await addQuestions(db, bankSpecs());
  });

  const setFor = async (date: string) =>
    db
      .select({ position: dailySetQuestions.position, id: questions.id, difficulty: questions.difficultyEstimate, category: questions.category })
      .from(dailySetQuestions)
      .innerJoin(questions, eq(questions.id, dailySetQuestions.questionId))
      .where(eq(dailySetQuestions.date, date))
      .orderBy(asc(dailySetQuestions.position));

  it("builds 14 days by default, with the ramp Easy, Easy, Medium, Hard, Nightmare and a different category in each set", async () => {
    const result = await service().scheduleDailySets("2026-12-10");
    expect(result.created).toHaveLength(14);
    expect(result.created[0]).toBe("2026-12-10");
    expect(result.created[13]).toBe("2026-12-23");
    expect(result.warnings).toEqual([]);
    for (const date of result.created) {
      const set = await setFor(date);
      expect(set.map((s) => s.difficulty)).toEqual([1, 1, 2, 3, 4]);
      expect(new Set(set.map((s) => s.category)).size).toBe(5);
    }
  });

  it("never uses a question twice, across days and across separate runs", async () => {
    const game = service();
    await game.scheduleDailySets("2026-12-10", 7);
    await game.scheduleDailySets("2026-12-17", 7);
    const all = await db.select({ id: dailySetQuestions.questionId }).from(dailySetQuestions);
    expect(all).toHaveLength(14 * 5);
    expect(new Set(all.map((r) => r.id)).size).toBe(14 * 5);
  });

  it("fills only the dates that are missing", async () => {
    const game = service();
    await game.scheduleDailySets("2026-12-10", 3);
    const before = await setFor("2026-12-10");
    await db.delete(dailySetQuestions).where(eq(dailySetQuestions.date, "2026-12-11"));
    await db.delete(dailySets).where(eq(dailySets.date, "2026-12-11"));
    const result = await game.scheduleDailySets("2026-12-10", 4);
    expect(result.created).toEqual(["2026-12-11", "2026-12-13"]);
    expect(result.existing).toEqual(["2026-12-10", "2026-12-12"]);
    expect(await setFor("2026-12-10")).toEqual(before);
    expect((await game.scheduleDailySets("2026-12-10", 4)).created).toEqual([]);
  });

  it("uses approved questions only", async () => {
    const extra = await addQuestions(db, (["draft", "retired", "flagged"] as const).flatMap((status) => bankSpecs([5, 5, 5, 5]).map((s) => ({ ...s, status }))));
    await service().scheduleDailySets("2026-12-10");
    const used = new Set((await db.select({ id: dailySetQuestions.questionId }).from(dailySetQuestions)).map((r) => r.id));
    expect(extra.some((id) => used.has(id))).toBe(false);
  });

  it("borrows the nearest difficulty when a pool is empty, warns, and keeps the question's real difficulty", async () => {
    await reset();
    await addQuestions(db, bankSpecs([4, 4, 4, 0])); // no Nightmare questions at all
    const warnings: string[] = [];
    const game = createGameService({ db, grade: fakeGrade, now: () => clock, random: seededRandom(7), warn: (m) => warnings.push(m) });
    const result = await game.scheduleDailySets("2026-12-10", 1);
    expect(result.created).toEqual(["2026-12-10"]);
    expect(warnings).toEqual(result.warnings);
    expect(warnings).toEqual(["2026-12-10 position 5: no unused difficulty 4 question, borrowed difficulty 3"]);

    const player = (await game.getOrCreatePlayer()).playerId;
    const { questions: payloads } = await game.startDailyRound(player, "2026-12-10");
    expect(payloads.map((p) => p.difficulty)).toEqual([1, 1, 2, 3, 3]); // slot 5 shows Hard, not Nightmare
  });

  describe("time-sensitive questions", () => {
    const fiveQuestions = (nightmare: QuestionSpec): QuestionSpec[] => [
      { category: "A", difficulty: 1 },
      { category: "B", difficulty: 1 },
      { category: "C", difficulty: 2 },
      { category: "D", difficulty: 3 },
      nightmare,
    ];
    const run = async (asOf: string) => {
      await reset();
      await addQuestions(db, fiveQuestions({ category: "E", difficulty: 4, timeSensitive: true, asOf }));
      return service().scheduleDailySets("2026-12-10", 1);
    };

    it("uses one whose as_of is within a year of the set's date, boundary included", async () => {
      expect((await run("2026-06-01")).created).toEqual(["2026-12-10"]);
      expect((await run("2025-12-10")).created).toEqual(["2026-12-10"]);
    });
    it("skips one more than a year old", async () => {
      const result = await run("2025-12-09");
      expect(result.created).toEqual([]);
      expect(result.skipped).toHaveLength(1);
      expect(result.skipped[0]!.date).toBe("2026-12-10");
    });
  });

  it("skips a date it can't fill, and says why, without creating half a set", async () => {
    await reset();
    await addQuestions(db, bankSpecs([2, 1, 1, 0])); // four questions
    const result = await service().scheduleDailySets("2026-12-10", 2);
    expect(result.created).toEqual([]);
    expect(result.skipped.map((s) => s.date)).toEqual(["2026-12-10", "2026-12-11"]);
    expect(await db.select().from(dailySets)).toHaveLength(0);
    expect(await db.select().from(dailySetQuestions)).toHaveLength(0);
  });

  describe("dry run", () => {
    const planned = (r: Awaited<ReturnType<ReturnType<typeof service>["scheduleDailySets"]>>) =>
      r.planned.map((p) => ({ date: p.date, ids: p.picks.map((x) => x.questionId) }));

    it("plans the sets and writes nothing", async () => {
      const result = await service().scheduleDailySets("2026-12-10", 5, { dryRun: true });
      expect(result.dryRun).toBe(true);
      expect(result.created).toEqual([]);
      expect(result.planned.map((p) => p.date)).toEqual(["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14"]);
      for (const p of result.planned) {
        expect(p.picks.map((x) => x.position)).toEqual([1, 2, 3, 4, 5]);
        expect(p.picks.map((x) => x.wanted)).toEqual([1, 1, 2, 3, 4]);
        expect(p.picks.every((x) => x.text.startsWith("Test question"))).toBe(true);
      }
      expect(await db.select().from(dailySets)).toHaveLength(0);
      expect(await db.select().from(dailySetQuestions)).toHaveLength(0);
    });

    it("plans exactly the sets a real run with the same randomness writes", async () => {
      const dry = await service().scheduleDailySets("2026-12-10", 6, { dryRun: true });
      const real = await service().scheduleDailySets("2026-12-10", 6);
      expect(real.dryRun).toBe(false);
      expect(real.created).toHaveLength(6);
      expect(planned(real)).toEqual(planned(dry));
      expect(await setFor("2026-12-12")).toEqual(
        dry.planned[2]!.picks.map((p) => expect.objectContaining({ position: p.position, id: p.questionId })),
      );
    });

    it("never plans the same question twice, and leaves dates that already have a set alone", async () => {
      await service().scheduleDailySets("2026-12-11", 1);
      const result = await service().scheduleDailySets("2026-12-10", 4, { dryRun: true });
      expect(result.existing).toEqual(["2026-12-11"]);
      expect(result.planned.map((p) => p.date)).toEqual(["2026-12-10", "2026-12-12", "2026-12-13"]);
      const ids = result.planned.flatMap((p) => p.picks.map((x) => x.questionId));
      const stored = (await db.select({ id: dailySetQuestions.questionId }).from(dailySetQuestions)).map((r) => r.id);
      expect(new Set([...ids, ...stored]).size).toBe(ids.length + stored.length);
    });

    it("reports borrows and warnings, and still writes nothing", async () => {
      await reset();
      await addQuestions(db, bankSpecs([4, 4, 4, 0]));
      const result = await service().scheduleDailySets("2026-12-10", 1, { dryRun: true });
      expect(result.warnings).toEqual(["2026-12-10 position 5: no unused difficulty 4 question, borrowed difficulty 3"]);
      expect(result.planned[0]!.picks[4]).toMatchObject({ wanted: 4, difficulty: 3 });
      expect(await db.select().from(dailySets)).toHaveLength(0);
    });

    it("reports a date it can't fill, and can be followed by a real run", async () => {
      await reset();
      await addQuestions(db, bankSpecs([2, 1, 1, 0]));
      const dry = await service().scheduleDailySets("2026-12-10", 1, { dryRun: true });
      expect(dry.skipped).toHaveLength(1);
      expect(dry.planned).toEqual([]);
      await addQuestions(db, bankSpecs());
      expect((await service().scheduleDailySets("2026-12-10", 1)).created).toEqual(["2026-12-10"]);
    });
  });

  it("rejects a bad date or day count", async () => {
    await rejects(service().scheduleDailySets("12/10/2026"), "invalid_date");
    await rejects(service().scheduleDailySets("2026-12-10", 0), "invalid_date");
  });
});

describe("startDailyRound and getRoundState", () => {
  let game: ReturnType<typeof service>;
  let playerId: string;
  beforeEach(async () => {
    await addQuestions(db, bankSpecs());
    game = service();
    await game.scheduleDailySets("2026-12-10", 3);
    playerId = (await game.getOrCreatePlayer()).playerId;
  });

  it("returns 5 payloads of text, category, difficulty and position only", async () => {
    const started = await game.startDailyRound(playerId, "2026-12-10");
    expect(started.created).toBe(true);
    expect(started.questions.map((q) => q.position)).toEqual([1, 2, 3, 4, 5]);
    for (const q of started.questions) expect(Object.keys(q).sort()).toEqual(["category", "difficulty", "position", "text"]);
  });

  it("is idempotent: one daily round per player per date", async () => {
    const first = await game.startDailyRound(playerId, "2026-12-10");
    const again = await game.startDailyRound(playerId, "2026-12-10");
    expect(again).toEqual({ ...first, created: false });
    expect(await db.select().from(rounds)).toHaveLength(1);
    expect(await db.select().from(roundQuestions)).toHaveLength(5);
  });

  it("copies the day's set, so every player gets the same questions in separate rounds", async () => {
    const other = (await game.getOrCreatePlayer()).playerId;
    const a = await game.startDailyRound(playerId, "2026-12-10");
    const b = await game.startDailyRound(other, "2026-12-10");
    expect(a.roundId).not.toBe(b.roundId);
    expect(a.questions).toEqual(b.questions);
  });

  it("records the questions as seen", async () => {
    await game.startDailyRound(playerId, "2026-12-10");
    expect(await db.select().from(seenQuestions).where(eq(seenQuestions.playerId, playerId))).toHaveLength(5);
  });

  it("starts only today's date, and needs a scheduled set and a real player", async () => {
    await rejects(game.startDailyRound(playerId, "2026-12-11"), "not_today");
    await rejects(game.startDailyRound(playerId, "2026-12-09"), "not_today");
    clock = noon("2026-12-14"); // today has no set
    await rejects(game.startDailyRound(playerId, "2026-12-14"), "no_set");
    await rejects(game.startDailyRound("00000000-0000-4000-8000-000000000000", "2026-12-10"), "player_not_found");
    await rejects(game.startDailyRound(playerId, "tomorrow"), "invalid_date");
    expect(await db.select().from(rounds)).toHaveLength(0);
  });

  it("keeps an unfinished round reachable after midnight in New York, and starts the new day separately", async () => {
    clock = new Date("2026-12-11T04:58:00Z"); // 11:58pm on the 10th
    const first = await game.startDailyRound(playerId, "2026-12-10");
    clock = new Date("2026-12-11T05:01:00Z"); // 12:01am on the 11th
    expect((await game.startDailyRound(playerId, "2026-12-10")).roundId).toBe(first.roundId);
    const next = await game.startDailyRound(playerId, "2026-12-11");
    expect(next.roundId).not.toBe(first.roundId);
    expect(next.created).toBe(true);
  });

  it("reports not started, in progress with the next position, then done with the score", async () => {
    expect(await game.getRoundState(playerId, "2026-12-10")).toEqual({ status: "not_started" });
    const { roundId } = await game.startDailyRound(playerId, "2026-12-10");
    expect(await game.getRoundState(playerId, "2026-12-10")).toEqual({ status: "in_progress", roundId, nextPosition: 1, total: 5, results: [] });

    const slots = await roundAnswers(roundId);
    await game.submitAnswer(playerId, roundId, 1, slots[0]!.canonical);
    await game.submitAnswer(playerId, roundId, 2, "wrong");
    expect(await game.getRoundState(playerId, "2026-12-10")).toEqual({
      status: "in_progress",
      roundId,
      nextPosition: 3,
      total: 5,
      results: [{ position: 1, correct: true }, { position: 2, correct: false }],
    });
    for (const s of slots.slice(2)) await game.submitAnswer(playerId, roundId, s.position, s.canonical);
    expect(await game.getRoundState(playerId, "2026-12-10")).toEqual({
      status: "done",
      roundId,
      score: 4,
      total: 5,
      results: [1, 2, 3, 4, 5].map((position) => ({ position, correct: position !== 2 })),
    });
    expect(await game.getRoundState(playerId, "2026-12-11")).toEqual({ status: "not_started" });
  });
});

describe("submitAnswer", () => {
  let game: ReturnType<typeof service>;
  let playerId: string;
  let roundId: string;
  let slots: Awaited<ReturnType<typeof roundAnswers>>;
  beforeEach(async () => {
    await addQuestions(db, bankSpecs());
    game = service();
    await game.scheduleDailySets("2026-12-10", 1);
    playerId = (await game.getOrCreatePlayer()).playerId;
    roundId = (await game.startDailyRound(playerId, "2026-12-10")).roundId;
    slots = await roundAnswers(roundId);
  });

  it("only takes the next unanswered position", async () => {
    await rejects(game.submitAnswer(playerId, roundId, 2, "x"), "out_of_order");
    await rejects(game.submitAnswer(playerId, roundId, 5, "x"), "out_of_order");
    await rejects(game.submitAnswer(playerId, roundId, 6, "x"), "no_such_position");
    await rejects(game.submitAnswer(playerId, roundId, 0, "x"), "no_such_position");
    expect(await db.select().from(answers)).toHaveLength(0);
    expect(await db.select().from(gradingLog)).toHaveLength(0);
  });

  it("rejects a repeat, and a double submit in flight records one answer", async () => {
    await game.submitAnswer(playerId, roundId, 1, slots[0]!.canonical);
    await rejects(game.submitAnswer(playerId, roundId, 1, slots[0]!.canonical), "already_answered");

    const results = await Promise.allSettled([
      game.submitAnswer(playerId, roundId, 2, slots[1]!.canonical),
      game.submitAnswer(playerId, roundId, 2, slots[1]!.canonical),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect((failed.reason as GameError).code).toBe("already_answered");
    expect(await db.select().from(answers)).toHaveLength(2);
    expect(await db.select().from(gradingLog)).toHaveLength(2);
  });

  it("refuses another player's round, a malformed id and an unknown round", async () => {
    const other = (await game.getOrCreatePlayer()).playerId;
    await rejects(game.submitAnswer(other, roundId, 1, "x"), "round_not_found");
    await rejects(game.submitAnswer(playerId, "nope", 1, "x"), "round_not_found");
    await rejects(game.submitAnswer(playerId, "00000000-0000-4000-8000-000000000000", 1, "x"), "round_not_found");
  });

  it("grades with the question text, the canonical answer and the accepted answers", async () => {
    let seen: unknown;
    grade = async (input) => ((seen = input), fakeGrade(input));
    await game.submitAnswer(playerId, roundId, 1, "  my answer ");
    const [row] = await db.select().from(questions).where(eq(questions.text, slots[0]!.text));
    expect(seen).toEqual({ question: row!.text, canonical: row!.canonicalAnswer, accepted: row!.acceptedAnswers, answer: "  my answer " });
  });

  it("reveals the canonical answer and the fact for that question only, after recording the answer", async () => {
    const first = await game.submitAnswer(playerId, roundId, 1, "wrong");
    const [q1] = await db.select().from(questions).where(eq(questions.text, slots[0]!.text));
    expect(first).toEqual({
      position: 1,
      correct: false,
      reason: "Not it.",
      canonicalAnswer: q1!.canonicalAnswer,
      whyFact: q1!.whyFact,
      done: false,
      nextQuestion: { position: 2, text: slots[1]!.text, category: expect.any(String), difficulty: 1 },
    });
    const text = JSON.stringify(first);
    for (const other of slots.slice(1)) expect(text).not.toContain(other.canonical);
  });

  it("writes the grading log: answer, question, ruling, reason, method, model and the LLM error flag", async () => {
    grade = async () => ({ correct: false, reason: "Couldn't check this one; appeal if you think you're right", method: "llm", model: "m1", llmError: true });
    await game.submitAnswer(playerId, roundId, 1, "typed");
    grade = async () => ({ correct: false, reason: "No answer given.", method: "skip" });
    await game.submitAnswer(playerId, roundId, 2, "   ");
    grade = fakeGrade;
    await game.submitAnswer(playerId, roundId, 3, slots[2]!.canonical);

    const log = await db.select().from(gradingLog).orderBy(asc(gradingLog.createdAt));
    const stored = await db.select().from(answers);
    expect(log).toHaveLength(3);
    const byAnswer = Object.fromEntries(log.map((l) => [l.answerText, l]));
    expect(byAnswer["typed"]).toMatchObject({ correct: false, method: "llm", model: "m1", llmError: true, reason: expect.stringContaining("appeal") });
    expect(byAnswer["   "]).toMatchObject({ correct: false, method: "skip", model: null, llmError: false });
    expect(byAnswer[slots[2]!.canonical]).toMatchObject({ correct: true, method: "exact", model: null, llmError: false });
    for (const l of log) {
      const a = stored.find((s) => s.id === l.answerId)!;
      expect(a).toMatchObject({ answerText: l.answerText, correct: l.correct, questionId: l.questionId });
    }
  });

  it("finishes the round on the 5th answer with the score and the streak", async () => {
    let last;
    for (const s of slots) last = await game.submitAnswer(playerId, roundId, s.position, s.position === 3 ? "wrong" : s.canonical);
    expect(last).toMatchObject({ position: 5, done: true, score: 4, streak: { current: 1, longest: 1 } });
    await rejects(game.submitAnswer(playerId, roundId, 5, "again"), "already_answered");
    expect(await db.select().from(streaks)).toHaveLength(1);
  });
});

describe("streaks", () => {
  let game: ReturnType<typeof service>;
  let playerId: string;
  beforeEach(async () => {
    await addQuestions(db, bankSpecs());
    game = service();
    playerId = (await game.getOrCreatePlayer()).playerId;
  });
  const streak = async () => (await db.select().from(streaks).where(eq(streaks.playerId, playerId)))[0];

  it("adds one for each consecutive day, resets after a gap and keeps the longest", async () => {
    await game.scheduleDailySets("2026-12-10", 8);
    expect((await playDay(game, playerId, "2026-12-10", noon("2026-12-10"))).last.streak).toEqual({ current: 1, longest: 1 });
    expect((await playDay(game, playerId, "2026-12-11", noon("2026-12-11"))).last.streak).toEqual({ current: 2, longest: 2 });
    expect((await playDay(game, playerId, "2026-12-12", noon("2026-12-12"))).last.streak).toEqual({ current: 3, longest: 3 });
    // The 13th is missed.
    expect((await playDay(game, playerId, "2026-12-14", noon("2026-12-14"))).last.streak).toEqual({ current: 1, longest: 3 });
    expect(await streak()).toMatchObject({ current: 1, longest: 3, lastPlayedDate: "2026-12-14" });
  });

  it("counts a wrong-answers round too: it is playing the day that counts", async () => {
    await game.scheduleDailySets("2026-12-10", 2);
    await playDay(game, playerId, "2026-12-10", noon("2026-12-10"), false);
    expect((await playDay(game, playerId, "2026-12-11", noon("2026-12-11"), false)).last.streak?.current).toBe(2);
  });

  it("is a streak of 2 when the 5th answer comes at 11:59pm and the next day's at 12:01am New York", async () => {
    await game.scheduleDailySets("2026-12-10", 2);
    await playDay(game, playerId, "2026-12-10", new Date("2026-12-11T04:59:30Z")); // 11:59:30pm on the 10th
    const next = await playDay(game, playerId, "2026-12-11", new Date("2026-12-11T05:01:00Z")); // 12:01am on the 11th
    expect(next.last.streak).toEqual({ current: 2, longest: 2 });
  });

  it("credits a round to the date it belongs to, even when finished after midnight", async () => {
    await game.scheduleDailySets("2026-12-10", 2);
    clock = new Date("2026-12-11T04:58:00Z"); // 11:58pm on the 10th
    const { roundId } = await game.startDailyRound(playerId, "2026-12-10");
    const slots = await roundAnswers(roundId);
    for (const s of slots.slice(0, 4)) await game.submitAnswer(playerId, roundId, s.position, s.canonical);
    clock = new Date("2026-12-11T05:02:00Z"); // 12:02am on the 11th
    await game.submitAnswer(playerId, roundId, 5, slots[4]!.canonical);
    expect(await streak()).toMatchObject({ current: 1, lastPlayedDate: "2026-12-10" });
    // Playing the 11th now extends it, rather than counting as "today again".
    expect((await playDay(game, playerId, "2026-12-11", new Date("2026-12-11T05:10:00Z"))).last.streak?.current).toBe(2);
  });

  it("leaves the streak alone when an older round is finished after a newer one", async () => {
    await game.scheduleDailySets("2026-12-10", 2);
    clock = new Date("2026-12-11T04:58:00Z");
    const old = await game.startDailyRound(playerId, "2026-12-10");
    const oldSlots = await roundAnswers(old.roundId);
    for (const s of oldSlots.slice(0, 4)) await game.submitAnswer(playerId, old.roundId, s.position, s.canonical);
    await playDay(game, playerId, "2026-12-11", new Date("2026-12-11T05:05:00Z"));
    expect(await streak()).toMatchObject({ current: 1, lastPlayedDate: "2026-12-11" });
    await game.submitAnswer(playerId, old.roundId, 5, oldSlots[4]!.canonical);
    expect(await streak()).toMatchObject({ current: 1, longest: 1, lastPlayedDate: "2026-12-11" });
  });

  it("counts 7, 8 and 9 March as consecutive, across the clocks going forward", async () => {
    await game.scheduleDailySets("2026-03-07", 3);
    for (const day of ["2026-03-07", "2026-03-08", "2026-03-09"]) await playDay(game, playerId, day, noon(day));
    expect(await streak()).toMatchObject({ current: 3, longest: 3, lastPlayedDate: "2026-03-09" });
  });

  it("counts 31 October, 1 and 2 November as consecutive, across the clocks going back", async () => {
    await game.scheduleDailySets("2026-10-31", 3);
    // Noon in New York is 16:00Z in summer time and 17:00Z once the clocks go back on 1 November.
    for (const [day, utcHour] of [["2026-10-31", 16], ["2026-11-01", 17], ["2026-11-02", 17]] as const) {
      await playDay(game, playerId, day, new Date(`${day}T${utcHour}:00:00Z`));
    }
    expect(await streak()).toMatchObject({ current: 3, longest: 3 });
  });
});

describe("flagQuestion", () => {
  let game: ReturnType<typeof service>;
  let playerId: string;
  let roundId: string;
  beforeEach(async () => {
    await addQuestions(db, bankSpecs());
    game = service();
    await game.scheduleDailySets("2026-12-10", 1);
    playerId = (await game.getOrCreatePlayer()).playerId;
    roundId = (await game.startDailyRound(playerId, "2026-12-10")).roundId;
  });

  it("records a flag, and a repeat updates the same row", async () => {
    await game.flagQuestion(playerId, roundId, 2, "The answer is wrong");
    await game.flagQuestion(playerId, roundId, 2, "Actually it is ambiguous");
    let rows = await db.select().from(questionFlags);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ playerId, reason: "Actually it is ambiguous" });
    await game.flagQuestion(playerId, roundId, 2); // no new reason: keep the last one
    rows = await db.select().from(questionFlags);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.reason).toBe("Actually it is ambiguous");
    await game.flagQuestion(playerId, roundId, 3);
    expect(await db.select().from(questionFlags)).toHaveLength(2);
  });

  it("refuses a round that isn't the player's and a position that isn't in it", async () => {
    const other = (await game.getOrCreatePlayer()).playerId;
    await rejects(game.flagQuestion(other, roundId, 1), "round_not_found");
    await rejects(game.flagQuestion(playerId, roundId, 9), "no_such_position");
    await rejects(game.flagQuestion(playerId, "nope", 1), "round_not_found");
    expect(await db.select().from(questionFlags)).toHaveLength(0);
  });
});

describe("appealRuling", () => {
  let game: ReturnType<typeof service>;
  let playerId: string;
  let roundId: string;
  let slots: Awaited<ReturnType<typeof roundAnswers>>;
  beforeEach(async () => {
    await addQuestions(db, bankSpecs());
    game = service();
    await game.scheduleDailySets("2026-12-10", 1);
    playerId = (await game.getOrCreatePlayer()).playerId;
    roundId = (await game.startDailyRound(playerId, "2026-12-10")).roundId;
    slots = await roundAnswers(roundId);
  });

  it("records an open appeal for an answered question, linked to that answer", async () => {
    await game.submitAnswer(playerId, roundId, 1, "wrong");
    expect(await game.appealRuling(playerId, roundId, 1, "  I wrote the same thing in other words  ")).toEqual({ status: "open", created: true });
    const [row] = await db.select().from(appeals);
    const [answer] = await db.select().from(answers);
    expect(row).toMatchObject({ answerId: answer!.id, playerId, note: "I wrote the same thing in other words", status: "open" });
  });

  it("works for a grader failure, which is what the appeal message points to", async () => {
    grade = async () => ({ correct: false, reason: "Couldn't check this one; appeal if you think you're right", method: "llm", model: "m", llmError: true });
    await game.submitAnswer(playerId, roundId, 1, "typed");
    expect((await game.appealRuling(playerId, roundId, 1)).created).toBe(true);
    expect((await db.select().from(appeals))[0]!.note).toBeNull();
  });

  it("refuses an unanswered position, including the next one up", async () => {
    await rejects(game.appealRuling(playerId, roundId, 1), "not_answered");
    await game.submitAnswer(playerId, roundId, 1, "wrong");
    await rejects(game.appealRuling(playerId, roundId, 2), "not_answered");
    await rejects(game.appealRuling(playerId, roundId, 5), "not_answered");
    expect(await db.select().from(appeals)).toHaveLength(0);
  });

  it("refuses a position that isn't in the round", async () => {
    await game.submitAnswer(playerId, roundId, 1, "wrong");
    await rejects(game.appealRuling(playerId, roundId, 6), "no_such_position");
    await rejects(game.appealRuling(playerId, roundId, 0), "no_such_position");
  });

  it("refuses another player's round, however the ids are written", async () => {
    await game.submitAnswer(playerId, roundId, 1, "wrong");
    const other = (await game.getOrCreatePlayer()).playerId;
    await rejects(game.appealRuling(other, roundId, 1), "round_not_found");
    await rejects(game.appealRuling(playerId, "nope", 1), "round_not_found");
    await rejects(game.appealRuling("nope", roundId, 1), "round_not_found");
    await rejects(game.appealRuling(playerId, "00000000-0000-4000-8000-000000000000", 1), "round_not_found");
    expect(await db.select().from(appeals)).toHaveLength(0);
  });

  it("is idempotent per answer: a repeat adds no row and keeps the first note", async () => {
    await game.submitAnswer(playerId, roundId, 1, "wrong");
    await game.appealRuling(playerId, roundId, 1, "first note");
    expect(await game.appealRuling(playerId, roundId, 1, "second note")).toEqual({ status: "open", created: false });
    expect(await game.appealRuling(playerId, roundId, 1)).toEqual({ status: "open", created: false });
    const rows = await db.select().from(appeals);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.note).toBe("first note");
  });

  it("is idempotent when requests overlap", async () => {
    await game.submitAnswer(playerId, roundId, 1, "wrong");
    const results = await Promise.all([game.appealRuling(playerId, roundId, 1), game.appealRuling(playerId, roundId, 1)]);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(await db.select().from(appeals)).toHaveLength(1);
  });

  it("gives each answer its own appeal, and reports the status someone set by hand", async () => {
    await game.submitAnswer(playerId, roundId, 1, "wrong");
    await game.submitAnswer(playerId, roundId, 2, "wrong");
    await game.appealRuling(playerId, roundId, 1);
    await game.appealRuling(playerId, roundId, 2);
    expect(await db.select().from(appeals)).toHaveLength(2);

    await db.update(appeals).set({ status: "upheld" }).where(eq(appeals.playerId, playerId));
    expect(await game.appealRuling(playerId, roundId, 1)).toEqual({ status: "upheld", created: false });
  });

  it("leaves the answer, the score and the streak as they were: upholding is manual", async () => {
    for (const s of slots) await game.submitAnswer(playerId, roundId, s.position, s.position === 1 ? "wrong" : s.canonical);
    await game.appealRuling(playerId, roundId, 1);
    expect(await game.getRoundState(playerId, "2026-12-10")).toMatchObject({ status: "done", score: 4 });
    expect((await db.select().from(answers).where(eq(answers.correct, false)))).toHaveLength(1);
  });

  it("returns no answer fields", async () => {
    await game.submitAnswer(playerId, roundId, 1, "wrong");
    const result = JSON.stringify(await game.appealRuling(playerId, roundId, 1));
    expect(result).not.toMatch(/ZZANS|ZZFACT|canonical|accepted|why/i);
  });
});

describe("answers are never returned before a question is answered", () => {
  it("keeps every canonical answer, accepted answer and fact out of everything but submitAnswer", async () => {
    await addQuestions(db, bankSpecs());
    const game = service();
    const outputs: unknown[] = [];
    const keep = async <T>(p: Promise<T>) => (outputs.push(await p), p);

    const { playerId } = await keep(game.getOrCreatePlayer());
    await keep(game.scheduleDailySets("2026-12-10", 2));
    expect(await keep(game.getRoundState(playerId, "2026-12-10"))).toEqual({ status: "not_started" });
    const { roundId } = await keep(game.startDailyRound(playerId, "2026-12-10"));
    await keep(game.startDailyRound(playerId, "2026-12-10"));
    await keep(game.getRoundState(playerId, "2026-12-10"));
    await keep(game.flagQuestion(playerId, roundId, 3, "wrong"));

    const slots = await roundAnswers(roundId);
    const revealed = await game.submitAnswer(playerId, roundId, 1, "wrong");
    expect(JSON.stringify(revealed)).toContain(slots[0]!.canonical);
    await keep(game.getRoundState(playerId, "2026-12-10"));
    for (const s of slots.slice(1)) await game.submitAnswer(playerId, roundId, s.position, "wrong");
    await keep(game.getRoundState(playerId, "2026-12-10"));
    await keep(game.startDailyRound(playerId, "2026-12-10"));

    const text = JSON.stringify(outputs);
    expect(text).not.toMatch(/ZZANS|ZZFACT/); // every canonical answer and every fact in the bank
    expect(text).not.toMatch(/canonical|accepted|whyFact|why_fact/i);
  });
});
