/** Shapes the screens receive. Types only, so client components can import this safely. */
import type { LineupSlot, QuestionPayload, RecapItem, RecapStat, Streak } from "@/game";

export type { LineupSlot, QuestionPayload, RecapItem, RecapStat, Streak };

export interface ProgressRow extends LineupSlot {
  state: "right" | "wrong" | "current" | "upcoming";
}

export type HomeView =
  /** No set for today. */
  | { kind: "closed"; streak: number }
  | { kind: "not_played"; date: string; streak: number; lineup: LineupSlot[]; showBulbKey: boolean }
  | { kind: "in_progress"; streak: number; answered: number; rows: ProgressRow[]; streakAtRisk: boolean }
  | { kind: "done"; streak: number; score: number; total: number; results: boolean[]; msToNextRound: number };

/** The final score screen and the answer review. Only built for a finished round. */
export interface FinalView {
  date: string;
  score: number;
  total: number;
  items: RecapItem[];
  streak: Streak;
  stat: RecapStat;
  msToNextRound: number;
}

export type PlayView =
  | { kind: "home" }
  | { kind: "question"; roundId: string; total: number; results: boolean[]; question: QuestionPayload }
  | { kind: "final"; final: FinalView };

/** The reveal for the question just answered. */
export interface Ruling {
  position: number;
  correct: boolean;
  reason: string;
  canonicalAnswer: string;
  whyFact: string | null;
}

export type SubmitResponse =
  | { ok: true; ruling: Ruling; next: QuestionPayload | null; final: FinalView | null }
  /** "stale": the screen no longer matches the round, so reload it. "failed": try again. */
  | { ok: false; error: "stale" | "failed" };

export interface ActionResponse {
  ok: boolean;
}
