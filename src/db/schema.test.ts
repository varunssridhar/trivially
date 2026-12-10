import { eq, is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/postgres-js";
import { describe, expect, it } from "vitest";
import * as schema from "./schema";

const tables = (Object.values(schema) as unknown[]).filter((v): v is PgTable => is(v, PgTable));

describe("schema", () => {
  it("has row-level security on every table, with no policies", () => {
    expect(tables).toHaveLength(12);
    for (const table of tables) {
      const { name, enableRLS, policies } = getTableConfig(table);
      expect({ name, enableRLS, policies: policies.length }).toEqual({ name, enableRLS: true, policies: 0 });
    }
  });

  it("sets updated_at when a question is updated", () => {
    // A mock database: builds the SQL without connecting to anything.
    const db = drizzle.mock({ schema });
    const { sql } = db
      .update(schema.questions)
      .set({ status: "retired" })
      .where(eq(schema.questions.sourceId, "x"))
      .toSQL();
    expect(sql).toContain('"updated_at" = ');
  });

  it("sets updated_at when an upsert updates a question", () => {
    const db = drizzle.mock({ schema });
    const { sql } = db
      .insert(schema.questions)
      .values({
        text: "t",
        canonicalAnswer: "a",
        acceptedAnswers: ["a"],
        category: "c",
        difficultyEstimate: 1,
        source: "s",
        sourceId: "i",
        license: "l",
        attribution: "x",
      })
      .onConflictDoUpdate({
        target: [schema.questions.source, schema.questions.sourceId],
        set: { text: "t2" },
      })
      .toSQL();
    expect(sql.slice(sql.indexOf("on conflict"))).toContain('"updated_at" = ');
  });
});
