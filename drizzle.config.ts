import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

// drizzle-kit does not read .env.local by itself.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// Migrations use the session pooler (DIRECT_URL). The app uses the transaction pooler (DATABASE_URL).
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    // drizzle-kit only needs a URL when it connects (migrate); `generate` does not.
    url: process.env.DIRECT_URL ?? "",
  },
});
