import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * App connection: the Supabase transaction pooler (DATABASE_URL), so prepared statements
 * must be off. Migrations use the session pooler, DIRECT_URL (see drizzle.config.ts).
 */
export function createDb(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = postgres(url, { prepare: false });
  return { db: drizzle(client, { schema }), client };
}

/** Any Drizzle Postgres database or transaction on our schema: postgres-js in the app, PGlite in tests. */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

export { schema };
