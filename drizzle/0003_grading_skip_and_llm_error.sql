ALTER TYPE "public"."grading_method" ADD VALUE 'skip';--> statement-breakpoint
ALTER TABLE "grading_log" ADD COLUMN "llm_error" boolean DEFAULT false NOT NULL;