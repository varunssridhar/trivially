/**
 * pnpm schedule:daily: fill in the daily sets for the next days, leaving dates that already have
 * one alone. Run it now and then (a scheduled job will take over later).
 *
 * Flags:
 *   --from YYYY-MM-DD   first date (default: today in New York)
 *   --days N            how many dates (default 14, at most 60)
 *
 * Env: DATABASE_URL.
 */
import { and, count, eq, notExists, sql } from "drizzle-orm";
import { parseArgs } from "node:util";
import { createDb, schema } from "../../src/db";
import { createGameService, newYorkDate } from "../../src/game";
import { describeError, scriptArgs } from "../lib/util";

async function main() {
  const { values } = parseArgs({
    args: scriptArgs(),
    options: { from: { type: "string" }, days: { type: "string", default: "14" } },
  });
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set. Add it to .env.local.");
  const from = values.from ?? newYorkDate(new Date());
  const days = Number(values.days);

  const { db, client } = createDb();
  try {
    const game = createGameService({ db, warn: () => {} }); // the warnings are printed below
    const result = await game.scheduleDailySets(from, days);

    console.log(`Daily sets from ${from} for ${days} days`);
    console.log(`  created   ${result.created.length}${result.created.length ? `  (${result.created[0]} to ${result.created.at(-1)})` : ""}`);
    console.log(`  existing  ${result.existing.length}  (left alone)`);
    console.log(`  skipped   ${result.skipped.length}`);
    for (const s of result.skipped) console.log(`    ${s.date}: ${s.reason}`);
    if (result.warnings.length) {
      console.log(`\nWarnings (${result.warnings.length}):`);
      for (const w of result.warnings) console.log(`  ${w}`);
    }

    // What is left to schedule, by difficulty: the bank runs out of Easy questions first.
    const unused = await db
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
      .groupBy(schema.questions.difficultyEstimate)
      .orderBy(schema.questions.difficultyEstimate);
    console.log(`\nUnused approved questions: ${unused.map((u) => `difficulty ${u.difficulty}: ${u.n}`).join(", ") || "none"}`);
    if (result.skipped.length) process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(describeError(err));
  process.exit(1);
});
