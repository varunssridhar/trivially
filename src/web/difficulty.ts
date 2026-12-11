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
