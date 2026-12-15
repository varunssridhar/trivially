/**
 * The global daily cap on LLM gradings, which is what bounds the grader's cost.
 *
 * The grader stays pure (no database), so the cap wraps its judge from outside: before each LLM call
 * the wrapper takes one slot from a counter in Postgres, and when none are left it throws. The grader
 * already turns any judge failure into its "Couldn't check this one; appeal" ruling (wrong,
 * `llmError: true`), so an answer over the cap is handled exactly like an LLM outage. Exact and
 * fuzzy matching run before the judge, so they never use a slot.
 */
import { lt, sql } from "drizzle-orm";
import { schema, type Database } from "../db";
import type { Grade } from "../game/context";
import { addDays, newYorkDate } from "../game/dates";
import { createLlmJudge, gradeAnswer, type Judge } from "../grader";

const { rateLimits } = schema;

export const DEFAULT_LLM_DAILY_CAP = 2000;

/** The counter's key in `rate_limits`. */
export const LLM_KEY = "llm";

/** Rows older than this many days are deleted. */
const KEEP_DAYS = 2;

/** Thrown in place of an LLM call once the day's slots are used. The grader treats it like any LLM failure. */
export class LlmCapReached extends Error {
  constructor(cap: number, day: string) {
    super(`The daily cap of ${cap} LLM gradings is used up for ${day}`);
    this.name = "LlmCapReached";
  }
}

/**
 * `LLM_DAILY_CAP`: a whole number of gradings per New York day. `0` turns the LLM step off. Anything
 * else (unset, empty, negative, fractional, not a number) gives the default.
 */
export function llmDailyCap(env: Record<string, string | undefined> = process.env): number {
  const raw = env.LLM_DAILY_CAP?.trim();
  if (!raw || !/^\d+$/.test(raw)) return DEFAULT_LLM_DAILY_CAP;
  const cap = Number(raw);
  return Number.isSafeInteger(cap) ? cap : DEFAULT_LLM_DAILY_CAP;
}

/**
 * Take one slot for `day`. Atomic: concurrent callers can't take more than `cap` between them, and a
 * refused call doesn't count, so the counter stops at the cap. `used` is the count after this call.
 */
export async function takeLlmSlot(db: Database, cap: number, day: string): Promise<{ granted: boolean; used: number }> {
  if (cap <= 0) return { granted: false, used: 0 };
  const [row] = await db
    .insert(rateLimits)
    .values({ key: LLM_KEY, day, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimits.key, rateLimits.day],
      set: { count: sql`${rateLimits.count} + 1` },
      setWhere: lt(rateLimits.count, cap),
    })
    .returning({ count: rateLimits.count });
  return row ? { granted: true, used: row.count } : { granted: false, used: cap };
}

/** Delete counters from before the last few days. Best effort: the table is a few rows. */
async function prune(db: Database, day: string): Promise<void> {
  await db.delete(rateLimits).where(lt(rateLimits.day, addDays(day, -KEEP_DAYS)));
}

export interface CappedGradeOptions {
  db: Database;
  /** Gradings per New York day. Defaults to `LLM_DAILY_CAP`, or 2,000. */
  cap?: number;
  /** The real judge. Defaults to the Claude judge; tests pass a fake. */
  judge?: Judge;
  now?: () => Date;
  /** Where the once-a-day warning and counter failures go. Defaults to console.warn. */
  warn?: (message: string) => void;
}

/**
 * The game service's `grade`: the real grader, with its LLM step behind the daily cap. A slot is taken
 * before the call and kept even if the call then fails, because a failed call can still be billed.
 * If the counter itself can't be reached, the call is refused too: the cap fails closed.
 */
export function createCappedGrade(options: CappedGradeOptions): Grade {
  const { db, cap = llmDailyCap(), now = () => new Date(), warn = (message) => console.warn(message) } = options;
  const inner = options.judge ?? createLlmJudge();
  let warnedCapOff = false;

  const judge: Judge = async (input) => {
    const day = newYorkDate(now());
    let slot;
    try {
      slot = await takeLlmSlot(db, cap, day);
    } catch (error) {
      warn(`LLM cap: the counter failed, so this answer was not sent to the LLM (${error instanceof Error ? error.message : String(error)})`);
      throw error;
    }
    if (!slot.granted) {
      if (cap <= 0 && !warnedCapOff) {
        warnedCapOff = true;
        warn("LLM cap: LLM_DAILY_CAP is 0, so answers that need the LLM are marked wrong with the appeal reason.");
      }
      throw new LlmCapReached(cap, day);
    }
    // Once a day, when the last slot goes: from here until midnight in New York, such answers are marked wrong.
    if (slot.used === cap) {
      warn(`LLM cap: all ${cap} LLM gradings for ${day} are used. Answers that need the LLM are marked wrong with the appeal reason until tomorrow.`);
    }
    if (slot.used === 1) await prune(db, day).catch(() => {});
    return inner(input);
  };

  return (input) => gradeAnswer(input, { judge });
}
