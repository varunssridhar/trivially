import { eq, inArray, sql } from "drizzle-orm";
import { schema } from "../db";
import type { GameContext } from "./context";
import { addDays, isDateString, yearBefore } from "./dates";
import { GameError } from "./errors";
import { pickSet } from "./pick-set";

export interface ScheduleResult {
  created: string[];
  /** Dates that already had a set and were left alone. */
  existing: string[];
  skipped: { date: string; reason: string }[];
  warnings: string[];
}

/**
 * Fill in the daily sets for `days` dates from `fromDate`, leaving dates that already have a
 * set alone. A question is never used in two daily sets, a time-sensitive question whose
 * `as_of` is over a year before the set's date is skipped, and an empty difficulty borrows
 * the nearest one with a warning. Takes an advisory lock so two runs can't race.
 */
export async function scheduleDailySets(ctx: GameContext, fromDate: string, days = 14): Promise<ScheduleResult> {
  if (!isDateString(fromDate)) throw new GameError("invalid_date", `"${fromDate}" is not a YYYY-MM-DD date`);
  if (!Number.isInteger(days) || days < 1 || days > 60) throw new GameError("invalid_date", "days must be 1 to 60");
  const dates = Array.from({ length: days }, (_, i) => addDays(fromDate, i));
  const result: ScheduleResult = { created: [], existing: [], skipped: [], warnings: [] };
  const warn = (message: string) => {
    result.warnings.push(message);
    ctx.warn(message);
  };

  await ctx.db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('trivially.schedule_daily'))`);
    const have = new Set(
      (await tx.select({ date: schema.dailySets.date }).from(schema.dailySets).where(inArray(schema.dailySets.date, dates))).map(
        (r) => r.date,
      ),
    );
    // Every question already in any daily set, past or future, is used up.
    const used = new Set(
      (await tx.select({ id: schema.dailySetQuestions.questionId }).from(schema.dailySetQuestions)).map((r) => r.id),
    );
    const approved = await tx
      .select({
        id: schema.questions.id,
        category: schema.questions.category,
        difficulty: schema.questions.difficultyEstimate,
        timeSensitive: schema.questions.timeSensitive,
        asOf: schema.questions.asOf,
      })
      .from(schema.questions)
      .where(eq(schema.questions.status, "approved"));

    for (const date of dates) {
      if (have.has(date)) {
        result.existing.push(date);
        continue;
      }
      const stale = yearBefore(date);
      const pool = approved.filter((q) => !used.has(q.id) && !(q.timeSensitive && (q.asOf === null || q.asOf < stale)));
      const picks = pickSet(pool, ctx.random);
      if (!picks) {
        const reason = `no valid set: ${pool.length} unused approved questions, and a set needs 5 in different categories`;
        result.skipped.push({ date, reason });
        warn(`${date}: ${reason}`);
        continue;
      }
      await tx.insert(schema.dailySets).values({ date });
      await tx
        .insert(schema.dailySetQuestions)
        .values(picks.map((p) => ({ date, position: p.position, questionId: p.question.id })));
      for (const p of picks) {
        used.add(p.question.id);
        if (p.question.difficulty !== p.wanted) {
          warn(`${date} position ${p.position}: no unused difficulty ${p.wanted} question, borrowed difficulty ${p.question.difficulty}`);
        }
      }
      result.created.push(date);
    }
  });
  return result;
}
