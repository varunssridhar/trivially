# Trivially

Daily trivia you can play via web or text
Status: in development. Milestone 1 (a playable web version) is under way.

# Why it's different
Trivia apps either reuse the same question banks or use AI to generate questions that are sometimes wrong. Trivially is built around trust and reach:
1. Typed answers, graded fairly. No multiple choice. An LLM judges your answer against the accepted answers, so "ken jenings" counts, and every ruling comes with a one-line reason you can appeal.
2. Every question checked. Questions go through a pipeline before anyone sees them: a cited source, a second model confirming the answer, and a check that only one answer is correct. Players can flag a bad question in one tap.
3. Difficulty from real players. A question's tier (Easy → Medium → Hard → I'm Ken Jennings) comes from how many players actually get it right, not from a label an AI guessed.
4. It meets you where you are. The daily questions arrive by text at a time you choose. No app to install. (Coming after milestone 1.)

# Stack
Next.js · TypeScript · Postgres (Supabase) · Drizzle · Claude API · Vitest · Vercel

# Credits
The starter questions are adapted from the Open Trivia Database, licensed under CC BY-SA 4.0. The adapted questions are shared under the same license.
