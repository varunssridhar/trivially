import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "@/db";
import { createGameService, type GameService } from "@/game";
import { addQuestions, bankSpecs, createTestDb, fakeGrade, seededRandom } from "@/game/testing";
import { BULB_KEY_COOKIE, type CookieJar } from "./cookies";
import { formatCountdown, formatDay, scoreLine, shareText } from "./format";
import { startRound, submit } from "./handlers";
import { homeView, msToNextRound, playView } from "./views";

let db: Database;
let reset: () => Promise<void>;
let close: () => Promise<void>;
let game: GameService;
let clock: Date;

/** Noon in New York. */
const noon = (date: string) => new Date(`${date}T17:00:00Z`);

beforeAll(async () => ({ db, reset, close } = await createTestDb()), 60_000);
afterAll(async () => close());
beforeEach(async () => {
  await reset();
  clock = noon("2026-12-10");
  await addQuestions(db, bankSpecs());
  game = createGameService({ db, grade: fakeGrade, now: () => clock, random: seededRandom(2), warn: () => {} });
  await game.scheduleDailySets("2026-12-10", 3);
});

function cookieJar(): CookieJar {
  const values = new Map<string, string>();
  return { get: (name) => values.get(name), set: (name, value) => void values.set(name, value) };
}

async function answer(jar: CookieJar, count: number) {
  for (let i = 0; i < count; i++) {
    const view = await playView(game, jar, clock);
    if (view.kind !== "question") throw new Error("expected a question");
    await submit(game, jar, { roundId: view.roundId, position: view.question.position, answer: "x" }, clock);
  }
}

describe("homeView", () => {
  it("opens the bulb key on a first visit only", async () => {
    const jar = cookieJar();
    expect(await homeView(game, jar, clock)).toMatchObject({ kind: "not_played", showBulbKey: true, streak: 0 });
    jar.set(BULB_KEY_COOKIE, "1", {} as never);
    expect(await homeView(game, jar, clock)).toMatchObject({ showBulbKey: false });
  });

  it("is closed when no set exists for today", async () => {
    clock = noon("2026-12-20");
    const jar = cookieJar();
    expect(await homeView(game, jar, clock)).toEqual({ kind: "closed", streak: 0 });
    expect(await startRound(game, jar, false)).toEqual({ ok: false });
  });

  it("shows progress with the current question, then the finished score", async () => {
    const jar = cookieJar();
    await startRound(game, jar, false);
    await answer(jar, 2);
    const home = await homeView(game, jar, clock);
    if (home.kind !== "in_progress") throw new Error("expected in progress");
    expect(home.answered).toBe(2);
    expect(home.rows.map((r) => r.state)).toEqual(["wrong", "wrong", "current", "upcoming", "upcoming"]);

    await answer(jar, 3);
    expect(await homeView(game, jar, clock)).toMatchObject({ kind: "done", score: 0, total: 5, streak: 1 });
  });

  it("warns about the streak only after 6 pm in New York, and only with a streak to lose", async () => {
    const jar = cookieJar();
    await startRound(game, jar, false);
    clock = new Date("2026-12-10T23:30:00Z"); // 6:30pm
    expect(await homeView(game, jar, clock)).toMatchObject({ kind: "in_progress", streakAtRisk: false });
    await answer(jar, 5);

    clock = noon("2026-12-11");
    await startRound(game, jar, false);
    clock = new Date("2026-12-11T22:59:00Z"); // 5:59pm
    expect(await homeView(game, jar, clock)).toMatchObject({ streak: 1, streakAtRisk: false });
    clock = new Date("2026-12-11T23:00:00Z"); // 6:00pm
    expect(await homeView(game, jar, clock)).toMatchObject({ streak: 1, streakAtRisk: true });
  });
});

describe("midnight", () => {
  it("counts down to the next New York date, across daylight saving", () => {
    const hours = (iso: string) => msToNextRound(new Date(iso)) / 3_600_000;
    expect(hours("2026-12-10T17:00:00Z")).toBeCloseTo(12, 3);
    expect(hours("2027-03-14T05:00:00Z")).toBeCloseTo(23, 3); // the short day
    expect(hours("2026-11-01T04:00:00Z")).toBeCloseTo(25, 3); // the long day
  });
});

describe("format", () => {
  it("writes dates, countdowns, the share text and a line for every score", () => {
    expect(formatDay("2026-12-07")).toBe("Mon, Dec 7");
    expect(formatCountdown(9 * 3_600_000 + 11 * 60_000 + 1)).toBe("9h 12m");
    expect(formatCountdown(59_000)).toBe("1m");
    expect(shareText("2026-12-07", [true, true, true, true, false])).toBe("Trivially · Dec 7 · 4/5\n🟢🟢🟢🟢⭕️");
    expect([0, 1, 2, 3, 4, 5].map(scoreLine)).toHaveLength(6);
    expect(scoreLine(4)).toBe("So close to Ken.");
  });
});
