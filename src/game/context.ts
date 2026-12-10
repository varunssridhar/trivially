import type { Database } from "../db";
import type { GradeInput, GradeResult } from "../grader";

export type Grade = (input: GradeInput) => Promise<GradeResult>;

export interface GameDeps {
  db: Database;
  /** Defaults to the real grader. Tests pass a fake. */
  grade?: Grade;
  /** The clock. Tests move it to check midnight in New York. */
  now?: () => Date;
  random?: () => number;
  /** Where scheduling warnings go. Defaults to console.warn. */
  warn?: (message: string) => void;
}

export type GameContext = Required<GameDeps>;
