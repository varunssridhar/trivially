import { addDays } from "./dates";

export interface StreakState {
  current: number;
  longest: number;
  lastPlayedDate: string | null;
}

/**
 * The streak after completing the Daily 5 of `date`: the day before the last one played adds 1,
 * the same or a later day changes nothing (finishing an older round after a newer one must not
 * reset it), and anything else starts again at 1.
 */
export function nextStreak(prev: StreakState | null, date: string): StreakState {
  if (!prev || prev.lastPlayedDate === null) return { current: 1, longest: Math.max(1, prev?.longest ?? 0), lastPlayedDate: date };
  if (prev.lastPlayedDate >= date) return prev;
  const current = prev.lastPlayedDate === addDays(date, -1) ? prev.current + 1 : 1;
  return { current, longest: Math.max(prev.longest, current), lastPlayedDate: date };
}
