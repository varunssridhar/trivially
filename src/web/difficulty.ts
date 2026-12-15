/** The four tiers, as docs/design/ui-spec.md names them. */
export interface Difficulty {
  /** The plain name: what screen readers and small text use. */
  label: string;
  tagline: string;
  description: string;
  icon: string;
}

const TIERS: Record<number, Difficulty> = {
  1: { label: "Easy", tagline: "Gimme", description: "Most of the bar gets it.", icon: "/icons/bulb-easy.svg" },
  2: { label: "Medium", tagline: "Tip of my tongue", description: "About half the bar gets it.", icon: "/icons/bulb-medium.svg" },
  3: { label: "Hard", tagline: "Phone a friend", description: "A few sharp tables get it.", icon: "/icons/bulb-hard.svg" },
  4: { label: "Nightmare", tagline: "I'm Ken Jennings", description: "Almost nobody. Bragging rights.", icon: "/icons/bulb-nightmare.svg" },
};

export const DIFFICULTIES = [1, 2, 3, 4].map((tier) => TIERS[tier]!);

export const difficulty = (tier: number): Difficulty => TIERS[tier] ?? TIERS[4]!;

/**
 * The host's one-line reaction on the answer screen, in the tagline's spirit. Only three cases get one:
 * a correct Hard, a correct Nightmare, and a missed Easy (gently). Everything else gets none.
 * A pass is the player saying "no idea", so even on Easy it gets no teasing.
 */
export function hostReaction(tier: number, correct: boolean, passed: boolean): string | null {
  if (correct && tier === 3) return "Didn't even need to phone a friend.";
  if (correct && tier === 4) return "I'm Ken Jennings energy.";
  if (!correct && !passed && tier === 1) return "That was a gimme…";
  return null;
}
