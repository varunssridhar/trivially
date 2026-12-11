/**
 * pnpm schedule:daily: fill in the daily sets for the next days, leaving dates that already have
 * one alone. Run it now and then (a scheduled job will take over later).
 *
 * Flags:
 *   --from YYYY-MM-DD   first date (default: today in New York)
 *   --days N            how many dates (default 14, at most 60)
 *   --dry-run           print the planned sets, borrows and warnings, and write nothing
 *
 * To schedule one day at a time: pnpm schedule:daily --days 1
 *
 * Env: DATABASE_URL (a dry run still reads the question bank from it, but never writes).
 */
import { and, count, eq, notExists, sql } from "drizzle-orm";
import { parseArgs } from "node:util";
import { createDb, schema } from "../../src/db";
import { createGameService, newYorkDate } from "../../src/game";
import { describeError, scriptArgs } from "../lib/util";
import { formatSchedule } from "./format";

async function main() {
  const { values } = parseArgs({
    args: scriptArgs(),
    options: {
      from: { type: "string" },
      days: { type: "string", default: "14" },
      "dry-run": { type: "boolean", default: false },
    },
  });
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set. Add it to .env.local.");
  const from = values.from ?? newYorkDate(new Date());
  const days = Number(values.days);

  const { db, client } = createDb();
  try {
    const game = createGameService({ db, warn: () => {} }); // the warnings are printed below
    const result = await game.scheduleDailySets(from, days, { dryRun: values["dry-run"] });

    // What is left to schedule, by difficulty: the bank runs out of Easy questions first.
    const rows = await db
      .select({ difficulty: schema.questions.difficultyEstimate, n: count() })
      .from(schema.questions)
      .where(
        and(
          eq(schema.questions.status, "approved"),
          notExists(
            db
              .select({ one: sql`1` })
              .from(schema.dailySetQuestions)
              .where(eq(schema.dailySetQuestions.questionId, schema.questions.id)),
          ),
        ),
      )
      .groupBy(schema.questions.difficultyEstimate);
    console.log(formatSchedule(result, from, days, new Map(rows.map((r) => [r.difficulty, r.n]))));
    if (result.skipped.length) process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(describeError(err));
  process.exit(1);
});
