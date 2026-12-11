/**
 * What the browser (or any other channel) is sent for a question that has not been
 * answered yet. It holds the text, category, difficulty and position, and nothing that
 * reveals the answer: not the canonical or accepted answers, and not `why_fact`, which
 * is about the answer. Grading and the answer reveal happen on the server.
 *
 * Every response that carries an unanswered question must go through a function here,
 * never a database row. It builds the object field by field, so a column added to
 * `questions` later is left out until someone adds it here on purpose.
 */
import type { questions } from "../db/schema";

type QuestionRow = typeof questions.$inferSelect;

export interface QuestionPayload {
  /** 1 to 5 in the Daily 5; 1 to 10 in a free-play round. Answers refer to a question by it. */
  position: number;
  text: string;
  category: string;
  /** 1 (easiest) to 4 (hardest): the share of adults expected to know the answer. */
  difficulty: number;
}

/** One line of tonight's lineup, shown before the round starts: no question text. */
export type LineupSlot = Omit<QuestionPayload, "text">;

export function toLineupSlot(
  question: Pick<QuestionRow, "category" | "difficultyEstimate">,
  position: number,
): LineupSlot {
  return { position, category: question.category, difficulty: question.difficultyEstimate };
}

export function toQuestionPayload(
  question: Pick<QuestionRow, "text" | "category" | "difficultyEstimate">,
  position: number,
): QuestionPayload {
  return {
    position,
    text: question.text,
    category: question.category,
    difficulty: question.difficultyEstimate,
  };
}
