import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const questionStatus = pgEnum("question_status", [
  "draft",
  "approved",
  "flagged",
  "retired",
]);

export const gradingMethod = pgEnum("grading_method", ["exact", "fuzzy", "llm", "skip"]);
export const appealStatus = pgEnum("appeal_status", ["open", "upheld", "denied"]);

export const roundType = pgEnum("round_type", ["daily", "free_play"]);

// Every table has row-level security on and no policies. That closes Supabase's public Data API;
// the app connects as the postgres role, which bypasses RLS. A test checks new tables too.

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const questions = pgTable(
  "questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    text: text("text").notNull(),
    canonicalAnswer: text("canonical_answer").notNull(),
    /** 1 to 6 answers, always including the canonical answer. */
    acceptedAnswers: text("accepted_answers").array().notNull(),
    category: text("category").notNull(),
    /**
     * The LLM's (or pack author's) guess, by the share of adults who would get it:
     * 1 Easy (over 70%), 2 Medium (40-70%), 3 Hard (15-40%), 4 I'm Ken Jennings (under 15%).
     */
    difficultyEstimate: smallint("difficulty_estimate").notNull(),
    /** Share of players who got it right (0 to 1). Null until there is real play data. */
    difficultyObserved: real("difficulty_observed"),
    source: text("source").notNull(),
    sourceId: text("source_id").notNull(),
    license: text("license").notNull(),
    attribution: text("attribution").notNull(),
    /** Open Trivia DB's own label (easy, medium, hard), for the multiple-choice original. Null for packs. */
    sourceDifficulty: text("source_difficulty"),
    /** The unmodified source question, kept for provenance. Null for generated questions. */
    originalText: text("original_text"),
    /** Where the answer can be checked. */
    sourceUrl: text("source_url"),
    /** The date the answer was true as of, mainly for time-sensitive questions. */
    asOf: date("as_of", { mode: "string" }),
    timeSensitive: boolean("time_sensitive").notNull().default(false),
    /** One sentence for the "why" card. Null if there is none the verify pass could confirm. */
    whyFact: text("why_fact"),
    status: questionStatus("status").notNull().default("draft"),
    createdAt: createdAt(),
    /**
     * A database trigger (drizzle/0001_updated_at_trigger.sql) sets this on every update,
     * including raw SQL and edits in Supabase. $onUpdate keeps Drizzle's SQL explicit too.
     */
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique("questions_source_source_id_unique").on(t.source, t.sourceId),
    check("questions_accepted_answers_count", sql`cardinality(${t.acceptedAnswers}) between 1 and 6`),
    check("questions_difficulty_estimate_range", sql`${t.difficultyEstimate} between 1 and 4`),
    check(
      "questions_source_difficulty_values",
      sql`${t.sourceDifficulty} is null or ${t.sourceDifficulty} in ('easy', 'medium', 'hard')`,
    ),
    check("questions_time_sensitive_needs_as_of", sql`${t.timeSensitive} = false or ${t.asOf} is not null`),
    check(
      "questions_difficulty_observed_range",
      sql`${t.difficultyObserved} is null or ${t.difficultyObserved} between 0 and 1`,
    ),
  ],
).enableRLS();

export const players = pgTable("players", {
  /** Web players get an anonymous id stored in a cookie. */
  id: uuid("id").primaryKey().defaultRandom(),
  /** The Supabase Auth user, once the player signs in (milestone 2). Null while anonymous. */
  authUserId: uuid("auth_user_id").unique(),
  displayName: text("display_name"),
  createdAt: createdAt(),
}).enableRLS();

/** One row per day. `date` is a calendar date in America/New_York. */
export const dailySets = pgTable("daily_sets", {
  date: date("date", { mode: "string" }).primaryKey(),
  createdAt: createdAt(),
}).enableRLS();

/** The 5 ordered questions of a daily set. `position` 1 is the easiest, 5 the hardest. */
export const dailySetQuestions = pgTable(
  "daily_set_questions",
  {
    date: date("date", { mode: "string" })
      .notNull()
      .references(() => dailySets.date, { onDelete: "cascade" }),
    position: smallint("position").notNull(),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id),
  },
  (t) => [
    primaryKey({ columns: [t.date, t.position] }),
    unique("daily_set_questions_date_question_unique").on(t.date, t.questionId),
    check("daily_set_questions_position_range", sql`${t.position} between 1 and 5`),
  ],
).enableRLS();

/** One play session: a player's Daily 5, or a free-play round. */
export const rounds = pgTable(
  "rounds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id),
    type: roundType("type").notNull(),
    /** Set for daily rounds only. */
    dailyDate: date("daily_date", { mode: "string" }).references(() => dailySets.date),
    /** Free play only. Null means Mixed. */
    category: text("category"),
    /** Free play only: 1 to 4, like questions.difficulty_estimate. Null means Mixed. */
    difficulty: smallint("difficulty"),
    createdAt: createdAt(),
  },
  (t) => [
    /** A player gets one go at each day's Daily 5. */
    uniqueIndex("rounds_one_daily_per_player")
      .on(t.playerId, t.dailyDate)
      .where(sql`${t.type} = 'daily'`),
    check("rounds_daily_date_matches_type", sql`(${t.type} = 'daily') = (${t.dailyDate} is not null)`),
    check(
      "rounds_filters_free_play_only",
      sql`${t.type} = 'free_play' or (${t.category} is null and ${t.difficulty} is null)`,
    ),
    check("rounds_difficulty_range", sql`${t.difficulty} is null or ${t.difficulty} between 1 and 4`),
  ],
).enableRLS();

/** The ordered questions served in a round. A daily round copies the day's set. */
export const roundQuestions = pgTable(
  "round_questions",
  {
    roundId: uuid("round_id")
      .notNull()
      .references(() => rounds.id, { onDelete: "cascade" }),
    position: smallint("position").notNull(),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id),
  },
  (t) => [
    primaryKey({ columns: [t.roundId, t.position] }),
    unique("round_questions_round_question_unique").on(t.roundId, t.questionId),
    check("round_questions_position_positive", sql`${t.position} >= 1`),
  ],
).enableRLS();

export const answers = pgTable(
  "answers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Who answered is the round's player. */
    roundId: uuid("round_id").notNull(),
    questionId: uuid("question_id").notNull(),
    answerText: text("answer_text").notNull(),
    correct: boolean("correct").notNull(),
    answeredAt: timestamp("answered_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("answers_round_question_unique").on(t.roundId, t.questionId),
    /** You can only answer a question that was served in the round. */
    foreignKey({
      name: "answers_round_question_fk",
      columns: [t.roundId, t.questionId],
      foreignColumns: [roundQuestions.roundId, roundQuestions.questionId],
    }),
  ],
).enableRLS();

export const streaks = pgTable("streaks", {
  playerId: uuid("player_id")
    .primaryKey()
    .references(() => players.id),
  current: integer("current").notNull().default(0),
  longest: integer("longest").notNull().default(0),
  lastPlayedDate: date("last_played_date", { mode: "string" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

export const seenQuestions = pgTable(
  "seen_questions",
  {
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.questionId] })],
).enableRLS();

/** Every grading decision. This log becomes the grader's eval set, so never skip a write. */
export const gradingLog = pgTable("grading_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Null for offline eval runs that are not tied to a player's answer. */
  answerId: uuid("answer_id").references(() => answers.id),
  questionId: uuid("question_id")
    .notNull()
    .references(() => questions.id),
  answerText: text("answer_text").notNull(),
  correct: boolean("correct").notNull(),
  reason: text("reason").notNull(),
  method: gradingMethod("method").notNull(),
  /** The model that ruled, when method is "llm". */
  model: text("model"),
  /** True when the LLM could not rule (timeout, API error): the answer was marked wrong unchecked. */
  llmError: boolean("llm_error").notNull().default(false),
  createdAt: createdAt(),
}).enableRLS();

/**
 * A player saying a question is wrong or unfair. Reviewed in Supabase for now.
 * One row per player and question: a repeat flag updates the existing row (upsert).
 */
export const questionFlags = pgTable(
  "question_flags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id),
    reason: text("reason"),
    createdAt: createdAt(),
  },
  (t) => [unique("question_flags_question_player_unique").on(t.questionId, t.playerId)],
).enableRLS();

/**
 * A player disagreeing with how their answer was graded. One per answer. Upholding or denying
 * is done by hand in Supabase for now: it changes `status` only and does not re-score the round
 * or touch the streak.
 */
export const appeals = pgTable("appeals", {
  id: uuid("id").primaryKey().defaultRandom(),
  answerId: uuid("answer_id")
    .notNull()
    .unique()
    .references(() => answers.id),
  playerId: uuid("player_id")
    .notNull()
    .references(() => players.id),
  note: text("note"),
  status: appealStatus("status").notNull().default("open"),
  createdAt: createdAt(),
}).enableRLS();

/**
 * Counters for limits, one row per key per day. Today there is one key, `llm`: the global daily cap
 * on LLM gradings. `day` is a calendar date in America/New_York, like `daily_sets.date`.
 */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.day] }), check("rate_limits_count_not_negative", sql`${t.count} >= 0`)],
).enableRLS();
