/** A question as the Open Trivia DB returns it, after base64 decoding. */
export interface OpenTdbQuestion {
  type: string;
  difficulty: string;
  category: string;
  question: string;
  correct_answer: string;
  incorrect_answers: string[];
}

/** A question that passed the filter and is ready for the LLM. */
export interface Candidate {
  /** Stable hash of the source question; there is no id in Open Trivia DB. */
  sourceId: string;
  /** Our category (one of 15), not Open Trivia DB's. */
  category: string;
  /** Open Trivia DB's own easy / medium / hard label, passed to the LLM as a hint. */
  difficultyHint: string;
  originalText: string;
  correctAnswer: string;
  wrongAnswers: string[];
}

export type SkipReason =
  | "ambiguous"
  | "multiple_valid"
  | "needs_choices"
  | "disputed_answer"
  | "time_sensitive"
  | "dull"
  | "model_refused"
  | "invalid_output";
