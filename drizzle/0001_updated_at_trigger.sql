-- Set questions.updated_at on every update, including raw SQL and edits made in Supabase.
-- Hand-written: Drizzle does not manage triggers, so keep this file when regenerating.
CREATE FUNCTION "public"."set_updated_at"() RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "questions_set_updated_at"
BEFORE UPDATE ON "public"."questions"
FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();
