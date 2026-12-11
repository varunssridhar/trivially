/**
 * app/ is a thin adapter over src/web. If a page reached into the database or the game service
 * itself, it could send the browser something the answer-safety tests never see.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const files = readdirSync("app", { recursive: true, encoding: "utf8" }).filter((f) => /\.(ts|tsx)$/.test(f));

const imports = (file: string) =>
  [...readFileSync(join("app", file), "utf8").matchAll(/(?:from|import\()\s*["']([^"']+)["']|^import\s+["']([^"']+)["']/gm)].map(
    (m) => m[1] ?? m[2]!,
  );

const FORBIDDEN = /^@\/(db|game|grader)(\/|$)|\/src\/|^drizzle-orm|^postgres$|^@anthropic-ai\//;

describe("app/", () => {
  it("has pages to check", () => {
    expect(files).toEqual(expect.arrayContaining(["page.tsx", "actions.ts", "play/page.tsx"]));
    expect(files.flatMap(imports)).toContain("@/web/handlers");
  });

  it.each(files)("%s reaches the game only through src/web", (file) => {
    expect(imports(file).filter((i) => FORBIDDEN.test(i))).toEqual([]);
  });
});
