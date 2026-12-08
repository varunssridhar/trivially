import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * App connection: the Supabase pooler (DATABASE_URL), which runs in transaction mode,
 * so prepared statements must be off. Migrations use DIRECT_URL (see drizzle.config.ts).
 */
export function createDb(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = postgres(url, { prepare: false });
  return { db: drizzle(client, { schema }), client };
}

export { schema };
