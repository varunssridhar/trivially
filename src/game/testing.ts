/**
 * Test helpers for the game service: an in-memory Postgres (PGlite) with the real migrations
 * applied, a way to fill the question bank, and a fake grader. Not used by the app.
 */
import { PGlite } from "@electric-sql/pglite";
import { getTableName, is, sql } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { schema, type Database } from "../db";
import type { Grade } from "./context";

export async function createTestDb() {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  const names = (Object.values(schema) as unknown[])
    .filter((v): v is PgTable => is(v, PgTable))
    .map((t) => `"${getTableName(t)}"`)
    .join(", ");
  return {
    db: db as Database,
    /** Empty every table between tests. */
    reset: async () => {
      await db.execute(sql.raw(`truncate table ${names} restart identity cascade`));
    },
    close: () => client.close(),
  };
}

export interface QuestionSpec {
  category: string;
  difficulty: number;
  status?: "draft" | "approved" | "flagged" | "retired";
  timeSensitive?: boolean;
  asOf?: string;
  text?: string;
  canonical?: string;
  accepted?: string[];
  whyFact?: string | null;
}

let counter = 0;

/** Insert questions (approved by default) and return their ids, in order. */
export async function addQuestions(db: Database, specs: QuestionSpec[]): Promise<string[]> {
  const rows = await db
    .insert(schema.questions)
    .values(
      specs.map((s) => {
        const n = ++counter;
        const canonical = s.canonical ?? `ZZANS${n}`;
        return {
          text: s.text ?? `Test question ${n}?`,
          canonicalAnswer: canonical,
          acceptedAnswers: s.accepted ?? [canonical],
          category: s.category,
          difficultyEstimate: s.difficulty,
          source: "test",
          sourceId: `test-${n}`,
          license: "test",
          attribution: "test",
          status: s.status ?? "approved",
          timeSensitive: s.timeSensitive ?? false,
          asOf: s.asOf ?? null,
          whyFact: s.whyFact === undefined ? `ZZFACT${n}` : s.whyFact,
        };
      }),
    )
    .returning({ id: schema.questions.id });
  return rows.map((r) => r.id);
}

export const CATEGORIES = ["A", "B", "C", "D", "E", "F", "G", "H"];

/** A bank big enough for 14 daily sets: `perTier[d - 1]` questions of difficulty d, across 8 categories. */
export function bankSpecs(perTier: [number, number, number, number] = [30, 16, 16, 16]): QuestionSpec[] {
  return perTier.flatMap((count, i) =>
    Array.from({ length: count }, (_, j) => ({ category: CATEGORIES[(j + i) % CATEGORIES.length]!, difficulty: i + 1 })),
  );
}

/** Right when the answer is the canonical one (ignoring case); otherwise wrong, as the LLM would say. */
export const fakeGrade: Grade = async ({ canonical, answer }) =>
  answer.trim().toLowerCase() === canonical.toLowerCase()
    ? { correct: true, reason: "That's right.", method: "exact" }
    : { correct: false, reason: "Not it.", method: "llm", model: "fake-model" };

/** A small seeded generator, so a test sees the same questions every run. */
export function seededRandom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
