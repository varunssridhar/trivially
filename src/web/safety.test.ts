/**
 * The browser never receives an answer before it is submitted. These tests play a round through
 * the same functions the pages and server actions use, and search everything they return.
 * Every question here has marker strings for its answers, so a leak shows up wherever it is.
 */
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { schema, type Database } from "@/db";
import { createGameService, type GameService } from "@/game";
import { addQuestions, createTestDb, fakeGrade, seededRandom } from "@/game/testing";
import { PLAYER_COOKIE, type CookieJar, type CookieOptions } from "./cookies";
import { appeal, flag, startRound, submit } from "./handlers";
import { homeView, playView } from "./views";

let db: Database;
let reset: () => Promise<void>;
let close: () => Promise<void>;
let game: GameService;
let slots: { position: number; text: string; canonical: string; accepted: string[]; fact: string | null }[];

const NOW = new Date("2026-12-10T17:00:00Z");

beforeAll(async () => ({ db, reset, close } = await createTestDb()), 60_000);
afterAll(async () => close());

beforeEach(async () => {
  await reset();
  const bank = [1, 1, 2, 3, 4].map((difficulty, i) => ({
    category: `Category ${i}`,
    difficulty,
    text: `Marker question ${i}?`,
    canonical: `ZZCANON${i}`,
    accepted: [`ZZCANON${i}`, `ZZALSO${i}`],
    whyFact: `ZZFACT${i}`,
  }));
  await addQuestions(db, bank);
  game = createGameService({ db, grade: fakeGrade, now: () => NOW, random: seededRandom(3), warn: () => {} });
  await game.scheduleDailySets("2026-12-10", 1);
  slots = await db
    .select({
      position: schema.dailySetQuestions.position,
      text: schema.questions.text,
      canonical: schema.questions.canonicalAnswer,
      accepted: schema.questions.acceptedAnswers,
      fact: schema.questions.whyFact,
    })
    .from(schema.dailySetQuestions)
    .innerJoin(schema.questions, eq(schema.questions.id, schema.dailySetQuestions.questionId))
    .orderBy(asc(schema.dailySetQuestions.position));
});

function cookieJar() {
  const values = new Map<string, string>();
  const options = new Map<string, CookieOptions>();
  const jar: CookieJar = {
    get: (name) => values.get(name),
    set: (name, value, opts) => {
      values.set(name, value);
      options.set(name, opts);
    },
  };
  return { jar, values, options };
}

const ANSWER_KEYS = /canonical|accepted|whyfact|why_fact/i;

/** Nothing about the answers from position `from` on, and no accepted-answer list at all. */
function expectNoAnswers(sent: unknown, from = 1) {
  const json = JSON.stringify(sent);
  for (const s of slots.filter((s) => s.position >= from)) {
    for (const secret of [s.canonical, ...s.accepted, s.fact!]) expect(json).not.toContain(secret);
  }
  expect(json).not.toContain("ZZALSO");
  if (from === 1) expect(json).not.toMatch(ANSWER_KEYS);
}

/** The text of questions after `position`: only the current one may be sent. */
function expectNoLaterQuestions(sent: unknown, position: number) {
  const json = JSON.stringify(sent);
  for (const s of slots.filter((s) => s.position > position)) expect(json).not.toContain(s.text);
}

describe("before anything is answered", () => {
  it("home shows the lineup without question text or answers, and creates no player", async () => {
    const { jar, values } = cookieJar();
    const home = await homeView(game, jar, NOW);
    expect(home.kind).toBe("not_played");
    expectNoAnswers(home);
    expectNoLaterQuestions(home, 0);
    expect(values.size).toBe(0);
    expect(await db.select().from(schema.players)).toHaveLength(0);
  });

  it("start, home and play send only the first question, with no answer fields", async () => {
    const { jar } = cookieJar();
    const started = await startRound(game, jar, true);
    expect(started).toEqual({ ok: true });

    const home = await homeView(game, jar, NOW);
    expect(home.kind).toBe("in_progress");
    expectNoAnswers(home);
    expectNoLaterQuestions(home, 0);

    const play = await playView(game, jar, NOW);
    expect(play).toMatchObject({ kind: "question", question: { position: 1, text: slots[0]!.text } });
    expectNoAnswers(play);
    expectNoLaterQuestions(play, 1);
  });

  it("sends the player to home from /play without creating a round", async () => {
    const { jar } = cookieJar();
    expect(await playView(game, jar, NOW)).toEqual({ kind: "home" });
    jar.set(PLAYER_COOKIE, (await game.getOrCreatePlayer()).playerId, {} as CookieOptions);
    expect(await playView(game, jar, NOW)).toEqual({ kind: "home" });
    expect(await db.select().from(schema.rounds)).toHaveLength(0);
  });
});

describe("during a round", () => {
  it("reveals only the answered question's answer, in every response, until the round is done", async () => {
    const { jar } = cookieJar();
    await startRound(game, jar, true);
    const view = await playView(game, jar, NOW);
    if (view.kind !== "question") throw new Error("expected a question");
    const { roundId } = view;

    for (const s of slots) {
      const response = await submit(game, jar, { roundId, position: s.position, answer: "a wrong guess" }, NOW);
      if (!response.ok) throw new Error("submit failed");
      expect(response.ruling.canonicalAnswer).toBe(s.canonical);
      if (s.position === 5) {
        expect(response.next).toBeNull();
        expect(response.final).toMatchObject({ score: 0, total: 5 });
        break;
      }
      expect(response.final).toBeNull();
      // The reveal covers this question and nothing after it.
      expectNoAnswers(response, s.position + 1);
      expectNoLaterQuestions(response, s.position + 1);
      expect(Object.keys(response.next!).sort()).toEqual(["category", "difficulty", "position", "text"]);

      const play = await playView(game, jar, NOW);
      expectNoAnswers(play);
      expectNoLaterQuestions(play, s.position + 1);
      expectNoAnswers(await homeView(game, jar, NOW));
      expectNoAnswers(await appeal(game, jar, { roundId, position: s.position }));
      expectNoAnswers(await flag(game, jar, { roundId, position: s.position }));
    }

    const final = await playView(game, jar, NOW);
    expect(final).toMatchObject({ kind: "final", final: { items: slots.map((s) => ({ canonicalAnswer: s.canonical })) } });
    expect(JSON.stringify(final)).not.toContain("ZZALSO");
  });

  it("gives nothing away for a skipped, repeated, malformed or foreign submit", async () => {
    const { jar } = cookieJar();
    await startRound(game, jar, true);
    const view = await playView(game, jar, NOW);
    if (view.kind !== "question") throw new Error("expected a question");
    const { roundId } = view;
    const stranger = cookieJar();
    await startRound(game, stranger.jar, true);

    const attempts = [
      await submit(game, jar, { roundId, position: 3, answer: "x" }, NOW),
      await submit(game, jar, { roundId, position: 1, answer: "x".repeat(2001) }, NOW),
      await submit(game, jar, { roundId: "nope", position: 1, answer: "x" }, NOW),
      await submit(game, jar, null, NOW),
      await submit(game, stranger.jar, { roundId, position: 1, answer: "x" }, NOW),
      await submit(game, cookieJar().jar, { roundId, position: 1, answer: "x" }, NOW),
    ];
    for (const response of attempts) expect(response).toEqual({ ok: false, error: "stale" });
    expect(await db.select().from(schema.answers)).toHaveLength(0);

    for (const action of [appeal, flag]) {
      expect(await action(game, stranger.jar, { roundId, position: 1 })).toEqual({ ok: false });
      expect(await action(game, jar, { roundId: "nope", position: 1 })).toEqual({ ok: false });
    }
    expect(await appeal(game, jar, { roundId, position: 1 })).toEqual({ ok: false }); // not answered yet
  });
});

describe("actions", () => {
  it("keeps the player in a long-lived httpOnly cookie, and replaces an id the server didn't issue", async () => {
    const { jar, values, options } = cookieJar();
    jar.set(PLAYER_COOKIE, "00000000-0000-4000-8000-000000000000", {} as CookieOptions);
    await startRound(game, jar, true);
    expect(values.get(PLAYER_COOKIE)).not.toBe("00000000-0000-4000-8000-000000000000");
    expect(options.get(PLAYER_COOKIE)).toEqual({ httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 400 * 86400 });
  });

  it("writes one appeal and one flag for the answered question", async () => {
    const { jar } = cookieJar();
    await startRound(game, jar, true);
    const view = await playView(game, jar, NOW);
    if (view.kind !== "question") throw new Error("expected a question");
    await submit(game, jar, { roundId: view.roundId, position: 1, answer: "x" }, NOW);
    for (let i = 0; i < 2; i++) {
      expect(await appeal(game, jar, { roundId: view.roundId, position: 1 })).toEqual({ ok: true });
      expect(await flag(game, jar, { roundId: view.roundId, position: 1 })).toEqual({ ok: true });
    }
    expect(await db.select().from(schema.appeals)).toHaveLength(1);
    expect(await db.select().from(schema.questionFlags)).toMatchObject([{ reason: "flag" }]);
  });
});
