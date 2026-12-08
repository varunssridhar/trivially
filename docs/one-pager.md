# Trivially — One-Pager

Last updated Dec 7, 2026 · Varun Sridhar · This file is the source of truth; `docs/decisions.md` has the detailed decision log.

## Thesis

A daily trivia game you can play by text: every question checked for accuracy, typed answers graded the way a fair bar host would grade them, and difficulty set by how real players actually do.

The space is crowded with question banks (Sporcle, Water Cooler Trivia) and AI quiz generators (Jotform, Quizgecko). None of them earn trust: banks repeat, and generators produce wrong or ambiguous questions. The bet is that **trust plus being easy to reach** beats having more questions.

This is a hobby project, not a company. It's meant to show product taste and full-stack judgment, and to give hands-on practice with three skills: LLM evals, payments, and agentic support.

## Who it's for

| Persona | Job to be done | Where they play | What wins them |
| --- | --- | --- | --- |
| Casual daily player | A 2-minute daily habit, like Wordle | Text message, web | A streak, a shareable grid, no app to download |
| Bar-league regular | Sharpen up and compete with friends | Web, text | Hard modes, fair grading, stats by category |
| Game host (offsite, party) | A great game in minutes, not hours | Web | Checked questions, host mode, export |

The casual player drives v1. Hosts are the second wedge, and the one most likely to pay.

## What sets it apart

1. **Trivia by text.** The daily question arrives by SMS at a time you pick, and you reply in plain words. One conversation thread handles the game, help and upgrades. No app to install and no habit to build: it shows up where you already are.
2. **A fair grader for typed answers.** An LLM judges free-text answers against the accepted answer and its variants: "ken jenings" counts, "the Jeopardy guy" probably counts, "Alex Trebek" doesn't. Every ruling comes with a one-line reason, and you can appeal it. This replaces multiple choice, which makes trivia too easy and feels like a test.
3. **Every question checked.** AI-generated questions go through a pipeline before anyone sees them: a cited source, a second model confirming the answer, a check that only one answer is correct, and a check that the answer isn't already in the question. Players can flag a bad question in one tap; flagged questions get pulled and fed back into the evals.
4. **Difficulty set by real players.** The LLM guesses a question's difficulty at first. After that, the share of players who get it right sets its real tier: Easy, Medium, Hard, or I'm Ken Jennings. Difficulty becomes a number that learns, not a label.
5. **"Surprise me" and topics on request.** Pick any topic ("90s Bollywood", "NYC subway") and get a checked set of 5 in seconds. The system tracks which questions you've seen, so you never get a repeat.
6. **Host mode.** Questions show on a big screen, teams answer from their phones, and the same grader scores them. Or export a checked pack of 20 with answer sheets. This came out of the offsite pain point.

The **why** card is a small, fun touch: after each answer, one surprising sentence about the topic. It turns a right/wrong result into something worth sharing.

## Game modes

Two modes, shown as a **Daily / Free play** toggle on the home screen. Both are "rounds" of questions in the same game service.

| | Daily 5 | Free play |
| --- | --- | --- |
| What it is | The same 5 questions for everyone, once a day, easy to hard | Pick a category (or Mixed) and a difficulty (or Mixed), play a round of 10 |
| Feels like | A shared ritual, like Wordle | A playground for practice |
| Channels | Web and SMS | Web only |
| Streaks and share grid | Yes, this is what they measure | Never; free play gets its own stats later (accuracy by category) |
| Sign-in | Not needed (anonymous player in a cookie) | First round anonymous, then sign-in required |
| Limit | One round per day | 10 questions per signed-in player per day free; more is a paid unlock |
| Price | Free forever | Free up to the limit; the paid unlock is the Stripe milestone |

Rules that keep the modes from interfering:

- Free play never serves questions reserved for upcoming Daily 5 sets. The game service keeps 14 days of daily sets scheduled.
- The free-play limit counts questions **served**, not answered, and an unfinished round resumes, so abandoning rounds doesn't reveal new questions.
- When a free-play category and difficulty pool runs short, widen to the neighboring difficulty and tell the player.

## Identity and sign-in

Ask for sign-in only when it's worth something to the player.

- **Daily 5:** no sign-in. Offer "sign in to save your streak across devices" after a few days.
- **Free play:** the first round is anonymous; after that, sign in, so the daily limit follows the account rather than the browser.
- **Paid unlock:** always tied to an account.
- **How:** Supabase Auth with email magic link and Google. Phone number with a text code comes later with SMS, and links the web account to the SMS player.
- **Merging:** an anonymous player becomes signed-in by linking to the account. If the account already has a player (a second device), the account's player wins, the anonymous history merges in, and the streak takes the longer of the two. If both played the same day's Daily 5, the account's round is kept.
- Determined people can still create extra email accounts. That's acceptable for a hobby project.

## V1 scope

V1 is the Daily 5 on the web, good enough to share with 20 friends, followed by free play, payments, SMS and support in that order. The six differentiators above are the north star; v1 ships the first four in their simplest form.

**In**

- Daily 5: the same 5 questions for everyone, mixed categories, getting harder as you go
- Free play with category and difficulty filters, 10 questions a day free (milestone 2)
- Typed answers graded by the LLM, with a reason shown and a way to appeal
- A starter bank of about 200 questions across 15 categories, converted from Open Trivia DB and run through the checking pipeline; raised to 500–1,000 before free play launches
- Streaks and a Wordle-style share grid
- Flag a question (reviewed in Supabase; no admin UI yet)
- Sign-in with Supabase Auth (milestone 2)
- Stripe in test mode: unlocking more free play, to build the webhook and "what has this user paid for" plumbing
- SMS for the Daily 5, with a choice of delivery time (Telegram as a stand-in while SMS registration is pending)
- Support agent v0, inside the same text thread, with 2 tools: restore a streak (once a month) and explain a grading call

**Out (for now)**

- Host mode and pack export
- Topics on request and "surprise me"
- Real charges, subscriptions, donations
- Head-to-head play, leagues, a native app

## Build plan

### Milestone 1: the Daily 5 on the web

The database, the game service and the web app, with a basic grader built in from the start. Typed answers are the core of the game, so it isn't playable without one. No sign-in and no free-play screens yet, but the data model already supports both.

1. **Database setup.** Questions (with accepted answers), players, daily sets, rounds and their questions, answers, streaks, seen questions, the grading log and question flags. *Done: schema and first migration.*
2. **Seed script.** Load Open Trivia DB, filter out questions that only work with choices, rewrite the rest with Claude Sonnet, and have Claude Opus answer each one independently; matches are approved, the rest stay drafts. Aim for 200 good questions. *Done: script and tests; first runs pending.*
3. **Game service.** Keep 14 days of Daily 5 sets scheduled, start a player's daily round, check an answer, update the streak. A clean API with no web-specific logic, so SMS plugs in later.
4. **Grader v0.** Exact or fuzzy match against the accepted answers first; the LLM only when that's unclear. Cheap, and most rulings stay predictable.
5. **Web app.** Play the Daily 5, see the result with a one-line reason, flag a question, share the grid.

**Done when:** Varun and 5 friends play for a week without him stepping in.

**Habit from day one:** log every grading decision (the answer, the ruling, the reason). That log becomes the grader's eval set.

### After milestone 1, in order

1. **Milestone 2: sign-in and free play.** Supabase Auth, the free-play setup screen, rounds of 10 with the 10-a-day limit, merging anonymous players. Raise the question bank to 500–1,000 first.
2. **Stripe in test mode.** Unlock more free play; webhooks decide what each player has paid for.
3. **SMS.** The Daily 5 by text, through the channel adapter.
4. **Support agent.** Inside the text thread, with limited tools.

## Question bank sources

The starter bank comes from converting Open Trivia DB to single-answer questions. TriviaQA is for testing the grader only, and everything after the starter bank is generated through the checking pipeline.

| Source | License | Format | Use |
| --- | --- | --- | --- |
| [Open Trivia DB](https://opentdb.com/api_config.php) | CC BY-SA 4.0 (share-alike, credit required) | Multiple choice, with the correct answer | Starter bank: hide the choices, rewrite as single-answer, generate accepted answers. Its wrong choices become test cases for the grader |
| TriviaQA | Unclear (listed as unknown on Hugging Face) | Single answer, with alternate spellings | Grader evals only; never shown to players |
| OpenQuizzDB | CC BY-SA 4.0 | Mixed; largely French in origin | Check English quality before using |
| The Trivia API | CC BY-NC 4.0; typed answers require a paid key | Multiple choice and typed answers | Skip: the non-commercial license clashes with paid unlocks |
| Jeopardy datasets | Bound by J! Archive's terms | Single answer | Skip for anything players see |
| Generated | Ours | Single answer, written in our voice | Long-term source, through the checking pipeline |

The share-alike license means converted Open Trivia DB questions stay CC BY-SA and keep the credit. That's fine for a hobby project.

## Longer term

The product grows outward from the daily habit: first more content, then hosts, then social play. Each phase starts only once the gate before it is met, which keeps a hobby project from sprawling.

1. **Daily habit (v1):** Daily 5 on web and SMS, free play, LLM answer grader, streaks and share grid, Stripe test mode, support agent v0.
   - *Gate:* 20 friends playing, 30% still playing after 30 days.
2. **Any topic:** "Surprise me", topics on request (generated and checked on demand), live difficulty tiers, why cards.
   - *Gate:* under 5 flagged questions per 1,000 served.
3. **Hosts:** big-screen host mode, phones as buzzers, 20-question packs, paid packs with live Stripe.
   - *Gate:* 3 real events hosted with it.
4. **Play together:** head-to-head, friend leagues, category stats, the support agent handles billing.

## Stack and key technical decisions

One game service, with each channel as a thin adapter in front of it. Adding WhatsApp or iMessage later never touches the game logic.

```
Web app (Next.js) ─┐
SMS (Twilio)      ─┼─> Conversation layer (one message format; routes play vs. help)
Telegram          ─┘          │                         │
                              ▼                         ▼
                        Support agent ──tools──> Game service ──grade──> Answer grader
                                                       │
                  Stripe ──events──> Postgres <──adds Qs── Checking pipeline
```

| Decision | Choice | Why |
| --- | --- | --- |
| How answers work | Typed answers plus an LLM grader | Fairer and harder than multiple choice; the main AI showcase |
| Where questions come from | A pre-checked bank for the Daily 5; generated on demand for topics, through the same checks | Daily play stays fast; topics stay fresh |
| Difficulty | The LLM's estimate first, then real answer rates | Difficulty based on actual data, not a label |
| Which models | A small, fast model for grading; a larger one for generating and checking; cached | Grading runs on every answer, so its cost adds up |
| Payments | Stripe webhooks decide unlocks; the client is never trusted | The right fintech pattern, practiced in test mode |
| Support agent | Tool calls with limits, an eval set, and a review log | The same pattern as production agents at work |
| Stack | Next.js, Postgres (Supabase), Twilio, Stripe, Claude API | Cheap and quick to ship; well-known tools leave room for the interesting parts |

## Success metrics and open questions

The one metric that matters is **day-30 retention of daily players**. Wordle-style games live or die by habit.

| Metric | What it tells us | V1 target |
| --- | --- | --- |
| Day-30 retention | Is the habit sticking? | 30% of the friends cohort |
| SMS vs web play rate | Does texting beat the web? | SMS players play more days |
| Flagged questions per 1,000 served | Is the checking pipeline working? | Under 5 |
| Grading appeals upheld | Is the grader fair? | Under 10% of appeals |
| Share-grid sends per player-week | Is it spreading on its own? | 1+ |

Targets are starting guesses, to revisit after the first month.

- [x] Voice: playful, like Wordle (Direction A in the design canvas), which leaves more room for personality.
- [ ] Grader cutoff: how unsure does fuzzy matching have to be before it hands off to the LLM?
- [ ] How strict should the grader be? Partial credit for a close answer, or right or wrong only?
- [ ] Is a daily SMS worth roughly 1 cent per message per user? Is there a cap on free SMS players?
- [x] Paid unlock: more free play beyond 10 questions a day. The Daily 5 stays free.
- [ ] Price and shape of the unlock: a one-time pack, a monthly pass, or both?
