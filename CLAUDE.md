# Trivially

A daily trivia game played on the web and, later, by text. Five questions a day, typed answers graded by an LLM, every question checked for accuracy, and streaks. This is a hobby project: it should show good product taste and clean full-stack decisions, so favor clarity over cleverness.

**Read these before starting any task:**
- `docs/one-pager.md`: product vision, v1 scope, milestone 1 build plan
- `docs/decisions.md`: decisions already made. Don't reopen them without asking.
- `docs/design/ui-spec.md`: for any UI work. Build from its tokens and match the reference screens in `docs/design/screens/`.

## Stack

- Next.js (App Router), TypeScript in strict mode
- Postgres (Supabase), with Drizzle as the ORM and Drizzle migrations
- Anthropic Claude API, used by the grader and the seed/rewrite script
- Vitest for tests
- Vercel for hosting, with a preview deploy for every branch
- pnpm for packages

## Architecture rules

- **The game service doesn't know about channels.** Game logic lives in `src/game/` and must not import from `app/`, Next.js, or any channel code. The web app (and later SMS and Telegram) are thin adapters that call the game service.
- **The grader is its own module** (`src/grader/`). Order of checks: exact match against accepted answers, then a normalized/fuzzy match, then the LLM only if the result is still unclear. Every ruling returns `{ correct, reason, method }`, with `model` and `llmError` when the LLM ruled or failed. `gradeAnswer` takes the question text too, but only the LLM step uses it, to tell what kind of answer is wanted; it is pure (no database), and the game service writes `grading_log`. The global daily cap on LLM gradings lives in `src/limits/`, which wraps the grader's judge from outside (`createCappedGrade`, wired in `src/web/server.ts`): over the cap the judge throws, and the grader already turns that into its `llmError` ruling.
- **Log every grading decision** to the `grading_log` table: the answer, the question, the ruling, the reason, and the method. This log becomes the eval set, so never skip it.
- **Unanswered questions leave the game service only through `src/game/question-payload.ts`:** `toQuestionPayload` (text, category, difficulty, position), or `toLineupSlot` for tonight's lineup (no text). The canonical answer leaves only from `submitAnswer` (for the question just answered, with `why_fact`) and `getRoundRecap` (the player's own round, once every question is answered).
- **`app/` goes through `src/web/` only.** Pages and server actions don't import the database, game service or grader; `src/web/` builds what each screen receives, which is what the answer-safety tests check. A test enforces the imports.
- **The Daily 5 is the same for everyone** on a given date (America/New_York) and is stored once in `daily_sets`. Don't pick questions at request time.
- **Track which questions each player has seen** in `seen_questions` from day one.
- **Questions keep where they came from:** `source`, `source_id`, `license`, `attribution`. Converted Open Trivia DB questions are CC BY-SA 4.0 and must keep their credit.

## Conventions

- Every table calls `.enableRLS()` and has no policies. The app connects as the `postgres` role, which bypasses RLS.
- `questions.updated_at` is set by a database trigger on every update (and by Drizzle's `update()`). The trigger lives in the hand-written migration `drizzle/0001_updated_at_trigger.sql`; never delete it when regenerating migrations.

- Keep pull requests small and focused on one task. Explain the plan before making large or multi-file changes.
- Write tests for game logic and the grader before marking a task done. UI tests are optional for now. Game service tests run against an in-memory Postgres (PGlite) with the real migrations applied (`src/game/testing.ts`).
- Put secrets only in `.env.local` (gitignored) and Vercel environment variables. Never commit keys. Keep `.env.example` up to date. Don't name an env file `.env.production.local` or `.env.production`: Next.js loads those for `build` and `start`.
- Environment variables: `DATABASE_URL` (Supabase transaction pooler, port 6543, used by the app and the seed script, `prepare: false`), `DIRECT_URL` (Supabase session pooler, port 5432, IPv4, used only by drizzle-kit migrations; not the direct `db.` host), `ANTHROPIC_API_KEY`. Optional: `SEED_MODEL` (default `claude-sonnet-5-5`) and `VERIFY_MODEL` (default `claude-opus-5-5`) for the seed script, `GRADER_MODEL` (default `claude-haiku-5-5`) for the LLM step of the grader, and `LLM_DAILY_CAP` (default 2000) for the most LLM gradings per New York day across all players.
- When a product or technical decision is made during a session, add one line to `docs/decisions.md` (date, decision, why).

## Commands

Run with pnpm (`packageManager` is pinned in `package.json`).

- `pnpm dev`: run locally
- `pnpm build` / `pnpm start`: production build and server
- `pnpm typecheck`: `tsc --noEmit`
- `pnpm test`: run tests once (`pnpm test:watch` to watch)
- `pnpm db:generate`: write a migration from `src/db/schema.ts` into `drizzle/` (no database needed)
- `pnpm db:migrate`: apply migrations to the database at `DIRECT_URL`
- `pnpm seed`: import and convert starter questions from Open Trivia DB. Flags: `--target N` (default 200), `--dry-run` (fetch and filter only), `--refresh` (ignore cached API responses), `--concurrency N`
- `pnpm eval:grader`: runs the real grader (LLM included) on a seeded sample of `data/grader-negatives.json`, hand-written right-answer variants and traps (`data/eval/grader-cases.json`, including prompt injection), and prints accuracy, false accepts and the LLM call count. Costs under a cent; flags `--negatives N` (default 40), `--concurrency N`. Exits 1 on a false accept or an LLM failure
- `pnpm schedule:daily`: fill in the next 14 days of daily sets; leaves dates that already have a set alone. Flags: `--from YYYY-MM-DD` (default today in New York), `--days N` (default 14, at most 60; `--days 1` schedules one day), `--dry-run` (print the planned sets, borrows, warnings and the questions left, and write nothing). Without `--dry-run` it writes to the database at `DATABASE_URL`
- `pnpm import:pack <file>`: import a hand-written question pack (format in `data/packs/README.md`). Flags: `--dry-run` (validate only), `--concurrency N`. Not `pnpm import`, which is a built-in pnpm command

Notes on `pnpm seed`:
- Raw Open Trivia DB responses and every LLM result are cached under `data/cache/` (gitignored), so re-runs cost nothing and don't call the API again.
- It is safe to re-run: questions are keyed on `(source, source_id)` and existing ones count toward the target.
- Questions the verify pass confirms are inserted as `approved`; the rest as `draft`, with the reason in `data/seed-report.json` (gitignored).
- The verify pass (`scripts/lib/verify.ts`, shared with `import:pack`) also fact-checks `why_fact`; an unconfirmed fact is stored as null.
- A confirmed question still stays `draft` if it contains its own answer or repeats a stored question (`scripts/lib/quality.ts`, shared with `import:pack`). These are literal checks only, so new batches still need a read-through.
- Each question's original wrong choices go to `data/grader-negatives.json` (committed; it is a future grader test set and carries the CC BY-SA credit).
