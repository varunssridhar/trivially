/**
 * Typo tolerance for typed answers. Whole answers only: an answer is compared with each
 * accepted answer as a whole, never as a part of it, so "Washington" can't match
 * "George Washington Carver". Digits are never edited, so "1453" can't match "1454".
 */
import { normalizeAnswer } from "./normalize";

/** Edits allowed for an answer of this many characters (the shorter of the two strings). */
export function allowedEdits(length: number): number {
  // One slip on a 4-letter answer is often a different word (Iran, Iraq), so those stay exact.
  if (length <= 4) return 0;
  if (length <= 9) return 1;
  return 2;
}

/**
 * Edit distance counting an insert, delete, substitution or swap of two neighbouring
 * letters as one edit. Gives up early and returns max + 1 once it must exceed max.
 */
export function editDistance(a: string, b: string, max: number): number {
  const x = [...a];
  const y = [...b];
  if (Math.abs(x.length - y.length) > max) return max + 1;
  let twoBack: number[] = [];
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const row = [i];
    for (let j = 1; j <= y.length; j++) {
      const cost = x[i - 1] === y[j - 1] ? 0 : 1;
      let d = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1]) {
        d = Math.min(d, twoBack[j - 2]! + 1);
      }
      row.push(d);
    }
    if (Math.min(...row) > max) return max + 1;
    twoBack = prev;
    prev = row;
  }
  return prev[y.length]!;
}

const digitRuns = (s: string) => s.match(/\d+/g)?.join(",") ?? "";

/** The accepted answer the typed answer is a typo of, if there is one. */
export function fuzzyMatch(answer: string, accepted: readonly string[]): string | undefined {
  const typed = normalizeAnswer(answer);
  if (typed === "") return undefined;
  return accepted.find((candidate) => {
    const target = normalizeAnswer(candidate);
    if (target === "" || digitRuns(typed) !== digitRuns(target)) return false;
    const max = allowedEdits(Math.min(typed.length, target.length));
    return max > 0 && editDistance(typed, target, max) <= max;
  });
}
