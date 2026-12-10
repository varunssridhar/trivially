# Decisions

One line per decision: date, decision, why. Newest at the bottom.

| Date | Decision | Why |
| --- | --- | --- |
| 2026-12-05 | Hobby project, not a company. Payments and the support agent are kept as learning goals | Practice in Stripe and agentic support without needing real revenue |
| 2026-12-05 | Typed answers graded by an LLM, not multiple choice | Fairer and harder; the main AI showcase |
| 2026-12-05 | One game service, with each channel (web, SMS, Telegram) as a thin adapter | Add channels without touching game logic |
| 2026-12-05 | SMS over WhatsApp for the daily push in the US | Meta blocks marketing templates to US numbers; SMS is the only channel that can send the daily question first |
| 2026-12-05 | Stripe in test mode only for v1 | Learn webhooks and paid unlocks without real charges |
| 2026-12-06 | Starter bank: about 200 questions converted from Open Trivia DB (CC BY-SA 4.0, keep the credit) | Openly licensed; filter out choice-only questions and rewrite the rest as single-answer |
| 2026-12-06 | TriviaQA used for grader evals only, never shown to players | License unclear |
| 2026-12-06 | Skip The Trivia API and Jeopardy datasets | Non-commercial license / J! Archive's terms |
| 2026-12-06 | Milestone 1 = database, game service, web app, plus grader v0 | Typed answers need a grader to be playable |
| 2026-12-06 | Grader order: exact, then fuzzy, then the LLM only when still unclear | Cheap, and rulings stay predictable |
| 2026-12-06 | Log every grading decision from day one | The log becomes the eval set |
| 2026-12-07 | Open Trivia DB's 24 categories collapse into our 15 (mapping in `scripts/seed/categories.ts`); `category` is a text column | Matches the 15 in the one-pager and stays cheap to change |
| 2026-12-07 | A daily set's 5 questions live in `daily_set_questions (date, position, question_id)`, not a `uuid[5]` column | Foreign keys keep the questions valid, and it is easy to ask which sets used a question |
| 2026-12-07 | `questions.accepted_answers` holds 1 to 6 answers, always including the canonical one; no invented variants when there is one natural form | Loose variants make the grader lenient in ways nobody chose |
| 2026-12-07 | `difficulty_estimate` is 1 to 4 (Easy, Medium, Hard, I'm Ken Jennings); `difficulty_observed` is the real correct-rate (0 to 1) and stays null until there is play data | The tier is computed from the rate in code, so the thresholds can change without a migration |
| 2026-12-07 | Seed script rewrites with Claude Sonnet 5.5 and skips ambiguous, multiple-valid, needs-choices, time-sensitive and disputed-answer questions | A skipped question costs nothing; a wrong or unfair one costs player trust |
| 2026-12-07 | Seed verify pass: a second model (default Claude Opus 5.5, `VERIFY_MODEL`) answers the rewritten question without seeing the accepted answers. A match makes the question `approved`; anything else stays `draft` and the reason is logged | Cheap independent check on the answer; the first step of the checking pipeline |
| 2026-12-07 | Open Trivia DB has no question ids, so `source_id` is a hash of category, question and correct answer | Keeps re-runs idempotent and lets existing questions count toward the target |
| 2026-12-07 | No auth in milestone 1: web players get an anonymous player id in a cookie. `player_identities` is deferred until SMS and Telegram | Keeps milestone 1 small; identities only matter once a second channel exists |
| 2026-12-07 | Database is Supabase: `DATABASE_URL` (pooler, `prepare: false`) for the app and seed, `DIRECT_URL` for drizzle-kit migrations | The pooler runs in transaction mode and can't run migrations or prepared statements |
| 2026-12-07 | Seed treats a model refusal as a skipped question rather than using server-side fallbacks | Trivia is benign, so refusals should be rare; skipping keeps the script on the stable API |
| 2026-12-07 | Two game modes, shown as a Daily / Free play toggle on the home screen. Daily 5: the same 5 questions for everyone, web and SMS, drives streaks and the share grid. Free play: pick a category (or Mixed) and a difficulty (or Mixed), play a round of 10, web only | A shared daily habit, plus a way to keep playing on your own terms |
| 2026-12-07 | Free play never affects streaks or daily stats; it gets its own stats later (accuracy by category) | Streaks and the share grid should mean one thing: you played the Daily 5 |
| 2026-12-07 | Free play never serves questions reserved for upcoming daily sets | No spoilers, and the Daily 5 stays fresh for everyone |
| 2026-12-07 | Free play allows 10 questions per signed-in player per America/New_York calendar day; more is a paid unlock, built in the Stripe milestone | Gives the Stripe milestone something real to unlock |
| 2026-12-07 | A play session is a `round` (`daily` or `free_play`) with its questions in `round_questions`; `answers` reference `round_id`, unique on `(round_id, question_id)` | Both modes share one model, so free play slots in later |
| 2026-12-07 | `players.auth_user_id` (nullable, unique) links a Supabase Auth user; an anonymous player becomes signed-in by setting it | History and streak carry over at sign-in |
| 2026-12-07 | The free-play daily limit is counted from `rounds` and `answers`, with no separate counter table | One source of truth that can't drift |
| 2026-12-07 | No entitlements table until the Stripe milestone | Nothing needs it yet |
| 2026-12-07 | Daily 5 needs no sign-in: an anonymous player id in a cookie | No friction on the daily habit |
| 2026-12-07 | Free play: the first round is anonymous, then sign-in is required | Lets people try it, and tracks the daily limit per account |
| 2026-12-07 | Auth is Supabase Auth with email magic link and Google; phone OTP comes later with SMS | Already on Supabase, and no passwords to manage |
| 2026-12-07 | Milestone 1 is the Daily 5 only, with no auth; build the round abstraction but no free-play UI | Ship the daily game first |
| 2026-12-07 | Milestone 2 is auth and free play with the 10 per day limit | Free play's limit needs accounts |
| 2026-12-07 | After milestone 2: Stripe test-mode unlock for more free play, then SMS, then the support agent | Replaces the earlier order, which put SMS before Stripe |
| 2026-12-07 | A player gets one daily round per date (partial unique index where `type = 'daily'`); `rounds.player_id` is required; `answers` has no `player_id` and can only reference a question served in its round | Stops replaying the Daily 5, and keeps one source of truth for who answered what |
| 2026-12-07 | The flag button ships in milestone 1, writing to `question_flags`; no admin UI yet, flags are reviewed in Supabase | Bad questions need a way out from the first week of play |
| 2026-12-07 | Seed 200 questions now; raise to 500 to 1,000 before milestone 2 | 200 is enough for the Daily 5 but thin for free play's category and difficulty filters |
| 2026-12-07 | When a free-play pool runs short, widen to the neighboring difficulty and tell the player | A full round beats a strict filter, as long as it isn't silent |
| 2026-12-07 | The game service keeps 14 days of daily sets scheduled; a scheduled job tops it up later | Free play can only avoid reserved questions if the sets already exist |
| 2026-12-07 | Milestone 2: the free-play limit counts questions served, not answered, and unfinished rounds resume | Otherwise abandoning rounds would reveal unlimited new questions |
| 2026-12-07 | Milestone 2: on sign-in from a second device, the account's player wins, the anonymous player's history merges into it, and the streak takes the longer of the two | Signing in should never cost a player their history or streak |
| 2026-12-07 | One flag per player per question (unique on `(question_id, player_id)`); a repeat flag updates the existing row | Repeat taps shouldn't inflate how often a question looks flagged |
| 2026-12-07 | Milestone 2 merge: if both players have a Daily 5 round for the same date, keep the account's round and leave that one round on the anonymous player; all other rounds and answers merge into the account | A player has one daily round per date, and nothing gets deleted |
| 2026-12-07 | Visual direction and voice: playful and bright, like Wordle (Direction A in the design canvas), not a quiz-show host | More room for personality in a daily habit |
| 2026-12-07 | Row-level security is on for every table, with no policies | Closes Supabase's public Data API; the app connects as the `postgres` role, which bypasses RLS |
| 2026-12-07 | `DIRECT_URL` is the Supabase session pooler (port 5432), not the direct `db.` host; `DATABASE_URL` stays the transaction pooler (port 6543) | The direct host is usually IPv6-only; the session pooler works over IPv4 and can run migrations |
| 2026-12-07 | A database trigger sets `questions.updated_at` on every update | Also covers raw SQL and hand edits in Supabase, where flags get reviewed |
| 2026-12-07 | Questions can also come from hand-written packs (`pnpm import:pack`, format in `data/packs/README.md`): source `curated`, license `original`, attribution = pack author, verified like seeded ones. `questions` gains `source_url`, `as_of`, `time_sensitive` and `why_fact`; no `fun_score` until there is a player-driven signal | A second source of good questions that goes through the same checks |
| 2026-12-07 | `why_fact` is written by the rewrite step (or the pack author) and fact-checked in a separate verify call; if the verifier isn't confident it is stored as null and the question is still used | A wrong fun fact costs trust. A separate call keeps the answer check blind, since the fact gives the answer away |
| 2026-12-07 | The seed skips `dull` questions: rote recall with no interesting hook | Playful questions are the product |
| 2026-12-07 | Every pack question needs a `source_url`; the database requires `as_of` on any time-sensitive question | Curated answers must be checkable, and a time-sensitive answer means nothing without its date |
| 2026-12-07 | Seed prompt: calculations and homework-style problems are always `dull`; a number, count or age is `dull` unless the number itself is surprising; easy classics stay | Easy is fine; dull isn't |
| 2026-12-07 | `why_fact` must be surprising and about the answer, or it is left empty | A flat fact is worse than none |
| 2026-12-07 | Difficulty is the share of adults who would get the rewritten question: 1 over 70%, 2 40 to 70%, 3 15 to 40%, 4 under 15%. Open Trivia DB's label is only a hint | The first sample bunched everything into 1 and 2 |
| 2026-12-07 | Accepted answers are only true variants of the canonical answer, and a question must not use words that echo its answer | Broader answers make grading unfair, and echoes give the answer away |
| 2026-12-07 | `questions.source_difficulty` keeps Open Trivia DB's original label (null for packs) | To compare it and the model's estimate with `difficulty_observed` once there is play data |
| 2026-12-08 | A verified question stays `draft` if its text contains an accepted answer or it repeats a stored question; a gloss in brackets no longer counts against the verifier's answer | The first full seed drafted good questions over bracketed extras and approved a duplicate and a giveaway |
| 2026-12-08 | Bad questions are set to `retired`, not deleted | The seed keys on `(source, source_id)`, so a retired question is never imported again |
| 2026-12-08 | The browser never receives accepted answers or the canonical answer before a question is answered. Question payloads hold only text, category, difficulty and position (`toQuestionPayload` in `src/game/`, with a test that no answer field gets through); grading and the answer reveal happen on the server | Anything sent to the browser can be read in its dev tools, and a leaked answer ends the game for that question |
| 2026-12-09 | Visual direction: bar trivia (back bar, chalkboard, answer sheet, bar-sign type), lightbulb difficulty icons with plain labels plus bar-talk taglines, one yellow action color. Spec in docs/design/ui-spec.md, reasons in docs/design/rationale.md | Every visual choice comes from the product's own world, not generic SaaS/AI defaults |
| 2026-12-09 | Laptops get the same single column (max 480 px), centered horizontally and vertically, with a full keyboard flow: answer field focused on open, Enter to lock in, Enter again for the next question | A five-question round reads best as one focused column, and keyboard play makes laptops faster than phones without a second layout |
| 2026-12-09 | Grader order: nothing typed, exact, fuzzy, "pass"-style answers, then the LLM (`GRADER_MODEL`, default `claude-haiku-5-5`). `gradeAnswer` is pure and returns `{ correct, reason, method, model?, llmError? }`; the game service logs it | Cheap checks first keeps most rulings free and instant, and a pure grader is easy to test and eval |
| 2026-12-09 | Answers are normalized before comparing: case, accents, apostrophes and punctuation, `&` as and, spelled-out numbers up to 999,999,999 as digits, a leading the/a/an. Ordinals and spoken years ("nineteen eighty four") are left to the LLM | Covers the common variants without a number parser that guesses |
| 2026-12-09 | Fuzzy matching compares whole answers only, allows no edits up to 4 characters, 1 edit up to 9, 2 beyond, and never edits digits | A part of a name must not pass ("Washington" for "George Washington Carver"), and one slip on a short answer is often a different word (Iran, Iraq) |
| 2026-12-09 | The LLM judge accepts only the same thing: a spelling, a common alternate name, or a person's last name alone (the Jeopardy rule). It rejects descriptions, hints, broader or adjacent answers, several guesses and part of a name that isn't a last name; when unsure it rejects. The player's answer is passed as JSON data and the prompt says to reject any instruction in it | Lenient where players are right, strict where a guess would pass; typed answers are untrusted input |
| 2026-12-09 | If the LLM fails or times out (8 seconds, no retry) the answer is wrong with reason "Couldn't check this one; appeal if you think you're right", method `llm` and `llmError` set. Empty, "pass"-style and over-200-character answers are wrong with method `skip` and no LLM call | A slow check mustn't hold up the game, and an LLM call isn't worth spending on a non-answer |
| 2026-12-09 | `pnpm eval:grader` is the grader's regression check: it runs the real model on sampled wrong choices, hand-written right-answer variants and traps including prompt injection, and exits 1 on a false accept or an LLM failure | The unit tests mock the LLM, so only this shows how the real judge behaves |
