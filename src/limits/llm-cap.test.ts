import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { schema, type Database } from "../db";
import { createGameService } from "../game";
import { addQuestions, bankSpecs, createTestDb, seededRandom } from "../game/testing";
import { LLM_ERROR_REASON, type Judge, type JudgeInput } from "../grader";
import { DEFAULT_LLM_DAILY_CAP, LLM_KEY, LlmCapReached, createCappedGrade, llmDailyCap, takeLlmSlot } from "./index";

const { rateLimits, gradingLog, answers } = schema;

let db: Database;
let reset: () => Promise<void>;
let close: () => Promise<void>;

// New York is UTC-5 in winter: noon there is 17:00Z, midnight is 05:00Z.
const noon = (date: string) => new Date(`${date}T17:00:00Z`);
let clock = noon("2026-12-10");
let warnings: string[] = [];
let judgeCalls: JudgeInput[] = [];
let judgeFails = false;

/** A fake LLM that rules right for the answer "llm-yes" and wrong for anything else. */
const judge: Judge = async (input) => {
  judgeCalls.push(input);
  if (judgeFails) throw new Error("the LLM is down");
  return { correct: input.answer === "llm-yes", reason: "The fake judge's ruling.", usage: { input: 1, output: 1 } };
};

const grade = (cap: number) => createCappedGrade({ db, cap, judge, now: () => clock, warn: (m) => warnings.push(m) });

const question = { question: "Which?", canonical: "Wobbleton", accepted: ["Wobbleton"] };
const used = async (day = "2026-12-10") =>
  (await db.select().from(rateLimits).where(eq(rateLimits.day, day))).find((r) => r.key === LLM_KEY)?.count ?? 0;

beforeAll(async () => {
  ({ db, reset, close } = await createTestDb());
}, 60_000);
afterAll(async () => close());
beforeEach(async () => {
  await reset();
  clock = noon("2026-12-10");
  warnings = [];
  judgeCalls = [];
  judgeFails = false;
});

describe("llmDailyCap", () => {
  it("defaults to 2,000", () => {
    expect(DEFAULT_LLM_DAILY_CAP).toBe(2000);
    expect(llmDailyCap({})).toBe(2000);
  });

  it("reads LLM_DAILY_CAP, and 0 turns the LLM step off", () => {
    expect(llmDailyCap({ LLM_DAILY_CAP: "500" })).toBe(500);
    expect(llmDailyCap({ LLM_DAILY_CAP: " 75 " })).toBe(75);
    expect(llmDailyCap({ LLM_DAILY_CAP: "0" })).toBe(0);
  });

  it("falls back to the default for anything that isn't a whole number", () => {
    for (const bad of ["", "  ", "abc", "-5", "1.5", "1e3", "2,000", "99999999999999999999"]) {
      expect(llmDailyCap({ LLM_DAILY_CAP: bad }), bad).toBe(2000);
    }
  });
});

describe("takeLlmSlot", () => {
  it("grants up to the cap, then refuses, and the counter stops at the cap", async () => {
    const results = [];
    for (let i = 0; i < 5; i++) results.push(await takeLlmSlot(db, 3, "2026-12-10"));
    expect(results.map((r) => r.granted)).toEqual([true, true, true, false, false]);
    expect(results.map((r) => r.used)).toEqual([1, 2, 3, 3, 3]);
    expect(await used()).toBe(3);
  });

  it("never grants more than the cap to concurrent callers", async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => takeLlmSlot(db, 5, "2026-12-10")));
    expect(results.filter((r) => r.granted)).toHaveLength(5);
    expect(await used()).toBe(5);
  });

  it("counts each day on its own", async () => {
    await takeLlmSlot(db, 1, "2026-12-10");
    expect((await takeLlmSlot(db, 1, "2026-12-10")).granted).toBe(false);
    expect((await takeLlmSlot(db, 1, "2026-12-11")).granted).toBe(true);
  });

  it("grants nothing, and writes nothing, when the cap is 0", async () => {
    expect(await takeLlmSlot(db, 0, "2026-12-10")).toEqual({ granted: false, used: 0 });
    expect(await db.select().from(rateLimits)).toHaveLength(0);
  });
});

describe("createCappedGrade", () => {
  it("sends answers the cheap checks can't settle to the LLM until the cap is used", async () => {
    const g = grade(2);
    expect(await g({ ...question, answer: "llm-yes" })).toMatchObject({ correct: true, method: "llm" });
    expect(await g({ ...question, answer: "llm-no" })).toMatchObject({ correct: false, method: "llm" });
    expect(judgeCalls).toHaveLength(2);
    expect(await used()).toBe(2);
  });

  it("over the cap, marks the answer wrong with the appeal reason, flagged as an LLM error, without calling the LLM", async () => {
    const g = grade(1);
    await g({ ...question, answer: "llm-yes" });
    const over = await g({ ...question, answer: "llm-yes" });
    expect(over).toMatchObject({ correct: false, reason: LLM_ERROR_REASON, method: "llm", llmError: true });
    expect(over.reason).toBe("Couldn't check this one; appeal if you think you're right");
    expect(judgeCalls).toHaveLength(1);
    expect(await used()).toBe(1);
  });

  it("still gives exact, fuzzy and pass answers their own rulings over the cap, using no slots", async () => {
    const g = grade(1);
    await g({ ...question, answer: "llm-yes" }); // uses the only slot
    expect(await g({ ...question, answer: "wobbleton" })).toMatchObject({ correct: true, method: "exact" });
    expect(await g({ ...question, answer: "Wobbleten" })).toMatchObject({ correct: true, method: "fuzzy" });
    expect(await g({ ...question, answer: "no idea" })).toMatchObject({ correct: false, method: "skip" });
    expect(await g({ ...question, answer: "" })).toMatchObject({ correct: false, method: "skip" });
    expect(judgeCalls).toHaveLength(1);
    expect(await used()).toBe(1);
  });

  it("keeps a slot when the LLM call fails, since a failed call can still be billed", async () => {
    judgeFails = true;
    const g = grade(2);
    expect(await g({ ...question, answer: "llm-yes" })).toMatchObject({ llmError: true, reason: LLM_ERROR_REASON });
    expect(await used()).toBe(1);
  });

  it("starts again at midnight in New York", async () => {
    const g = grade(1);
    clock = new Date("2026-12-11T04:59:00Z"); // 11:59 pm on the 10th
    await g({ ...question, answer: "llm-yes" });
    expect(await g({ ...question, answer: "llm-yes" })).toMatchObject({ llmError: true });
    clock = new Date("2026-12-11T05:01:00Z"); // 12:01 am on the 11th
    expect(await g({ ...question, answer: "llm-yes" })).toMatchObject({ correct: true, method: "llm" });
    expect(await used("2026-12-10")).toBe(1);
    expect(await used("2026-12-11")).toBe(1);
  });

  it("refuses every LLM call when the cap is 0", async () => {
    const g = grade(0);
    expect(await g({ ...question, answer: "llm-yes" })).toMatchObject({ llmError: true, reason: LLM_ERROR_REASON });
    expect(judgeCalls).toHaveLength(0);
    expect(await db.select().from(rateLimits)).toHaveLength(0);
  });

  it("fails closed, and says so, when the counter can't be reached", async () => {
    const broken = new Proxy(db, {
      get: (target, prop, receiver) => (prop === "insert" ? () => { throw new Error("no connection"); } : Reflect.get(target, prop, receiver)),
    });
    const g = createCappedGrade({ db: broken, cap: 5, judge, now: () => clock, warn: (m) => warnings.push(m) });
    expect(await g({ ...question, answer: "llm-yes" })).toMatchObject({ llmError: true, reason: LLM_ERROR_REASON });
    expect(judgeCalls).toHaveLength(0);
    expect(warnings.join("\n")).toContain("no connection");
  });

  it("throws LlmCapReached from the judge's side", () => {
    expect(new LlmCapReached(3, "2026-12-10").message).toContain("3");
  });

  it("deletes counters from more than two days ago on the first slot of a day", async () => {
    await db.insert(rateLimits).values([
      { key: LLM_KEY, day: "2026-12-05", count: 9 },
      { key: LLM_KEY, day: "2026-12-08", count: 4 },
    ]);
    await grade(5)({ ...question, answer: "llm-yes" });
    const days = (await db.select().from(rateLimits)).map((r) => r.day).sort();
    expect(days).toEqual(["2026-12-08", "2026-12-10"]);
  });
});

describe("the once-a-day warning", () => {
  it("is logged once, when the last slot is taken, and not again for refused answers", async () => {
    const g = grade(3);
    for (let i = 0; i < 2; i++) await g({ ...question, answer: "llm-no" });
    expect(warnings).toEqual([]);
    await g({ ...question, answer: "llm-no" });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("all 3 LLM gradings for 2026-12-10");
    for (let i = 0; i < 4; i++) await g({ ...question, answer: "llm-no" });
    expect(warnings).toHaveLength(1);
  });

  it("is logged again the next day", async () => {
    const g = grade(1);
    await g({ ...question, answer: "llm-no" });
    clock = noon("2026-12-11");
    await g({ ...question, answer: "llm-no" });
    expect(warnings).toHaveLength(2);
    expect(warnings[1]).toContain("2026-12-11");
  });
});

describe("in the game service", () => {
  it("marks answers over the cap wrong in grading_log with llm_error set, and exact answers stay right", async () => {
    await addQuestions(db, bankSpecs());
    const game = createGameService({
      db,
      grade: grade(2),
      now: () => clock,
      random: seededRandom(7),
      warn: () => {},
    });
    await game.scheduleDailySets("2026-12-10", 1);
    const { playerId } = await game.getOrCreatePlayer();
    const { roundId } = await game.startDailyRound(playerId, "2026-12-10");
    const slots = await db
      .select({ position: schema.roundQuestions.position, canonical: schema.questions.canonicalAnswer })
      .from(schema.roundQuestions)
      .innerJoin(schema.questions, eq(schema.questions.id, schema.roundQuestions.questionId))
      .where(eq(schema.roundQuestions.roundId, roundId))
      .orderBy(schema.roundQuestions.position);

    // Four answers that need the LLM, then an exact one.
    const results = [];
    for (const slot of slots.slice(0, 4)) results.push(await game.submitAnswer(playerId, roundId, slot.position, "llm-yes"));
    results.push(await game.submitAnswer(playerId, roundId, 5, slots[4]!.canonical));

    expect(results.map((r) => [r.correct, r.reason])).toEqual([
      [true, "The fake judge's ruling."],
      [true, "The fake judge's ruling."],
      [false, LLM_ERROR_REASON],
      [false, LLM_ERROR_REASON],
      [true, "That's right."],
    ]);
    const log = await db.select().from(gradingLog);
    expect(log.map((r) => [r.method, r.llmError, r.correct]).sort()).toEqual(
      [
        ["exact", false, true],
        ["llm", false, true],
        ["llm", false, true],
        ["llm", true, false],
        ["llm", true, false],
      ].sort(),
    );
    expect(judgeCalls).toHaveLength(2);
    expect((await db.select().from(answers)).filter((a) => !a.correct)).toHaveLength(2);
  });
});
