/**
 * Choose the 5 questions of one daily set: the difficulty ramp Easy, Easy, Medium, Hard,
 * Nightmare (difficulty 1, 1, 2, 3, 4), with a different category in every slot.
 */
export const RAMP = [1, 1, 2, 3, 4] as const;

export interface PoolQuestion {
  id: string;
  category: string;
  /** The question's own difficulty, 1 to 4. */
  difficulty: number;
}

export interface Pick {
  position: number;
  question: PoolQuestion;
  /** The difficulty the slot asks for. When it differs from the question's, the slot was borrowed. */
  wanted: number;
}

/** Search steps allowed before settling for the best set found so far. */
const STEP_LIMIT = 20_000;

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/**
 * Each slot takes a question of its own difficulty when one is left. When that difficulty
 * has none (or only categories already used), it borrows the nearest difficulty, the easier
 * one on a tie. Among valid sets it prefers the one that borrows least, so an early choice
 * never causes a borrow that a different choice would avoid. Returns null when no valid set
 * exists.
 */
export function pickSet(pool: readonly PoolQuestion[], random: () => number): Pick[] | null {
  if (pool.length < RAMP.length) return null;
  const ordered = shuffled(pool, random);
  const gap = (q: PoolQuestion, wanted: number) => Math.abs(q.difficulty - wanted);

  // Best case per slot, ignoring categories: the nearest difficulty anything in the pool has.
  // Summed from each slot to the end, it lets the search stop once nothing can beat what it has.
  const floor = RAMP.map((wanted) => Math.min(...ordered.map((q) => gap(q, wanted))));
  const floorFrom = (slot: number) => floor.slice(slot).reduce((a, b) => a + b, 0);

  const chosen: Pick[] = [];
  const usedCategories = new Set<string>();
  let best: Pick[] | null = null;
  let bestCost = Infinity;
  let steps = 0;

  const candidates = (wanted: number) =>
    ordered
      .filter((q) => !usedCategories.has(q.category) && !chosen.some((c) => c.question.id === q.id))
      .sort((a, b) => gap(a, wanted) - gap(b, wanted) || a.difficulty - b.difficulty);

  /** Returns true when the search should stop. */
  const search = (slot: number, cost: number): boolean => {
    if (slot === RAMP.length) {
      best = chosen.map((c) => ({ ...c }));
      bestCost = cost;
      return cost === floorFrom(0);
    }
    const wanted = RAMP[slot]!;
    for (const question of candidates(wanted)) {
      if (++steps > STEP_LIMIT) return true;
      const next = cost + gap(question, wanted);
      if (next + floorFrom(slot + 1) >= bestCost) break; // candidates run nearest first, so the rest are no better
      chosen.push({ position: slot + 1, question, wanted });
      usedCategories.add(question.category);
      const stop = search(slot + 1, next);
      chosen.pop();
      usedCategories.delete(question.category);
      if (stop) return true;
    }
    return false;
  };

  search(0, 0);
  return best;
}
