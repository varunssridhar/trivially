CREATE TYPE "public"."grading_method" AS ENUM('exact', 'fuzzy', 'llm');--> statement-breakpoint
CREATE TYPE "public"."question_status" AS ENUM('draft', 'approved', 'flagged', 'retired');--> statement-breakpoint
CREATE TYPE "public"."round_type" AS ENUM('daily', 'free_play');--> statement-breakpoint
CREATE TABLE "answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"round_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"answer_text" text NOT NULL,
	"correct" boolean NOT NULL,
	"answered_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "answers_round_question_unique" UNIQUE("round_id","question_id")
);
--> statement-breakpoint
ALTER TABLE "answers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "daily_set_questions" (
	"date" date NOT NULL,
	"position" smallint NOT NULL,
	"question_id" uuid NOT NULL,
	CONSTRAINT "daily_set_questions_date_position_pk" PRIMARY KEY("date","position"),
	CONSTRAINT "daily_set_questions_date_question_unique" UNIQUE("date","question_id"),
	CONSTRAINT "daily_set_questions_position_range" CHECK ("daily_set_questions"."position" between 1 and 5)
);
--> statement-breakpoint
ALTER TABLE "daily_set_questions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "daily_sets" (
	"date" date PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "daily_sets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "grading_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"answer_id" uuid,
	"question_id" uuid NOT NULL,
	"answer_text" text NOT NULL,
	"correct" boolean NOT NULL,
	"reason" text NOT NULL,
	"method" "grading_method" NOT NULL,
	"model" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "grading_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "players" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auth_user_id" uuid,
	"display_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "players_auth_user_id_unique" UNIQUE("auth_user_id")
);
--> statement-breakpoint
ALTER TABLE "players" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "question_flags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"question_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "question_flags_question_player_unique" UNIQUE("question_id","player_id")
);
--> statement-breakpoint
ALTER TABLE "question_flags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"text" text NOT NULL,
	"canonical_answer" text NOT NULL,
	"accepted_answers" text[] NOT NULL,
	"category" text NOT NULL,
	"difficulty_estimate" smallint NOT NULL,
	"difficulty_observed" real,
	"source" text NOT NULL,
	"source_id" text NOT NULL,
	"license" text NOT NULL,
	"attribution" text NOT NULL,
	"original_text" text,
	"source_url" text,
	"as_of" date,
	"time_sensitive" boolean DEFAULT false NOT NULL,
	"why_fact" text,
	"status" "question_status" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "questions_source_source_id_unique" UNIQUE("source","source_id"),
	CONSTRAINT "questions_accepted_answers_count" CHECK (cardinality("questions"."accepted_answers") between 1 and 6),
	CONSTRAINT "questions_difficulty_estimate_range" CHECK ("questions"."difficulty_estimate" between 1 and 4),
	CONSTRAINT "questions_time_sensitive_needs_as_of" CHECK ("questions"."time_sensitive" = false or "questions"."as_of" is not null),
	CONSTRAINT "questions_difficulty_observed_range" CHECK ("questions"."difficulty_observed" is null or "questions"."difficulty_observed" between 0 and 1)
);
--> statement-breakpoint
ALTER TABLE "questions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "round_questions" (
	"round_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"question_id" uuid NOT NULL,
	CONSTRAINT "round_questions_round_id_position_pk" PRIMARY KEY("round_id","position"),
	CONSTRAINT "round_questions_round_question_unique" UNIQUE("round_id","question_id"),
	CONSTRAINT "round_questions_position_positive" CHECK ("round_questions"."position" >= 1)
);
--> statement-breakpoint
ALTER TABLE "round_questions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"type" "round_type" NOT NULL,
	"daily_date" date,
	"category" text,
	"difficulty" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rounds_daily_date_matches_type" CHECK (("rounds"."type" = 'daily') = ("rounds"."daily_date" is not null)),
	CONSTRAINT "rounds_filters_free_play_only" CHECK ("rounds"."type" = 'free_play' or ("rounds"."category" is null and "rounds"."difficulty" is null)),
	CONSTRAINT "rounds_difficulty_range" CHECK ("rounds"."difficulty" is null or "rounds"."difficulty" between 1 and 4)
);
--> statement-breakpoint
ALTER TABLE "rounds" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "seen_questions" (
	"player_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seen_questions_player_id_question_id_pk" PRIMARY KEY("player_id","question_id")
);
--> statement-breakpoint
ALTER TABLE "seen_questions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "streaks" (
	"player_id" uuid PRIMARY KEY NOT NULL,
	"current" integer DEFAULT 0 NOT NULL,
	"longest" integer DEFAULT 0 NOT NULL,
	"last_played_date" date,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "streaks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "answers" ADD CONSTRAINT "answers_round_question_fk" FOREIGN KEY ("round_id","question_id") REFERENCES "public"."round_questions"("round_id","question_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_set_questions" ADD CONSTRAINT "daily_set_questions_date_daily_sets_date_fk" FOREIGN KEY ("date") REFERENCES "public"."daily_sets"("date") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_set_questions" ADD CONSTRAINT "daily_set_questions_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grading_log" ADD CONSTRAINT "grading_log_answer_id_answers_id_fk" FOREIGN KEY ("answer_id") REFERENCES "public"."answers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grading_log" ADD CONSTRAINT "grading_log_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_flags" ADD CONSTRAINT "question_flags_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_flags" ADD CONSTRAINT "question_flags_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_questions" ADD CONSTRAINT "round_questions_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_questions" ADD CONSTRAINT "round_questions_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_daily_date_daily_sets_date_fk" FOREIGN KEY ("daily_date") REFERENCES "public"."daily_sets"("date") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seen_questions" ADD CONSTRAINT "seen_questions_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seen_questions" ADD CONSTRAINT "seen_questions_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "streaks" ADD CONSTRAINT "streaks_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "rounds_one_daily_per_player" ON "rounds" USING btree ("player_id","daily_date") WHERE "rounds"."type" = 'daily';