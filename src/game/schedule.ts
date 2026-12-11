import { eq, inArray, sql } from "drizzle-orm";
import { schema } from "../db";
import type { GameContext } from "./context";
import { addDays, isDateString, yearBefore } from "./dates";
import { GameError } from "./errors";
import { pickSet } from "./pick-set";

export interface PlannedPick {
  position: number;
  questionId: string;
  text: string;
  category: string;
  /** The question's own difficulty. */
  difficulty: number;
  /** The difficulty the slot asks for. When it differs from `difficulty`, the slot was borrowed. */
  wanted: number;
}

export interface PlannedSet {
  date: string;
  picks: PlannedPick[];
}

export interface ScheduleOptions {
  /** Work out the sets and report them without writing anything. */
  dryRun?: boolean;
}

export interface ScheduleResult {
  dryRun: boolean;
  /** Dates whose sets were written. Always empty in a dry run. */
  created: string[];
  /** Every set this run made, or would make in a dry run, with its questions. */
  planned: PlannedSet[];
  /** Dates that already had a set and were left alone. */
  existing: string[];
  skipped: { date: string; reason: string }[];
  warnings: string[];
}

/**
 * Fill in the daily sets for `days` dates from `fromDate`, leaving dates that already have a
 * set alone. A question is never used in two daily sets, a time-sensitive question whose
 * `as_of` is over a year before the set's date is skipped, and an empty difficulty borrows
 * the nearest one with a warning. Takes an advisory lock so two runs can't race. With `dryRun`
 * it plans and reports the same sets but writes nothing.
 */
export async function scheduleDailySets(
  ctx: GameContext,
  fromDate: string,
  days = 14,
  options: ScheduleOptions = {},
): Promise<ScheduleResult> {
  if (!isDateString(fromDate)) throw new GameError("invalid_date", `"${fromDate}" is not a YYYY-MM-DD date`);
  if (!Number.isInteger(days) || days < 1 || days > 60) throw new GameError("invalid_date", "days must be 1 to 60");
  const dates = Array.from({ length: days }, (_, i) => addDays(fromDate, i));
  const dryRun = options.dryRun ?? false;
  const result: ScheduleResult = { dryRun, created: [], planned: [], existing: [], skipped: [], warnings: [] };
  const warn = (message: string) => {
    result.warnings.push(message);
    ctx.warn(message);
  };

  await ctx.db.transaction(async (tx) => {
    // A dry run can't write even by mistake: the database refuses. It needs no lock, as it plans nothing durable.
    if (dryRun) await tx.execute(sql`set transaction read only`);
    else await tx.execute(sql`select pg_advisory_xact_lock(hashtext('trivially.schedule_daily'))`);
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
        text: schema.questions.text,
        category: schema.questions.category,
        difficulty: schema.questions.difficultyEstimate,
        timeSensitive: schema.questions.timeSensitive,
        asOf: schema.questions.asOf,
      })
      .from(schema.questions)
      .where(eq(schema.questions.status, "approved"));

    const textById = new Map(approved.map((q) => [q.id, q.text]));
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
      if (!dryRun) {
        await tx.insert(schema.dailySets).values({ date });
        await tx
          .insert(schema.dailySetQuestions)
          .values(picks.map((p) => ({ date, position: p.position, questionId: p.question.id })));
        result.created.push(date);
      }
      result.planned.push({
        date,
        picks: picks.map((p) => ({
          position: p.position,
          questionId: p.question.id,
          text: textById.get(p.question.id)!,
          category: p.question.category,
          difficulty: p.question.difficulty,
          wanted: p.wanted,
        })),
      });
      for (const p of picks) {
        used.add(p.question.id);
        if (p.question.difficulty !== p.wanted) {
          warn(`${date} position ${p.position}: no unused difficulty ${p.wanted} question, borrowed difficulty ${p.question.difficulty}`);
        }
      }
    }
  });
  return result;
}
