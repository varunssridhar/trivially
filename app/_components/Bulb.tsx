import { difficulty } from "@/web/difficulty";

/** A difficulty bulb. The plain label is its alternative text; pass `decorative` when the label is written beside it. */
export function Bulb({ tier, size, decorative = false }: { tier: number; size: number; decorative?: boolean }) {
  const { icon, label } = difficulty(tier);
  // A local SVG: next/image has nothing to optimise.
  return <img src={icon} width={size} height={size} alt={decorative ? "" : label} />;
}
