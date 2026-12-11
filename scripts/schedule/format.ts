/** Terminal output for pnpm schedule:daily. Pure, so it can be tested. */
import type { PlannedSet, ScheduleResult } from "../../src/game";

const DIFFICULTY = ["", "Easy", "Medium", "Hard", "Nightmare"];
const label = (difficulty: number) => DIFFICULTY[difficulty] ?? `d${difficulty}`;
const short = (text: string, max = 64) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

function formatSet(set: PlannedSet): string[] {
  const lines = [set.date];
  for (const p of set.picks) {
    const borrowed = p.difficulty !== p.wanted;
    lines.push(
      `  ${p.position}  ${label(p.wanted).padEnd(9)}  ${label(p.difficulty).padEnd(9)}  ${p.category.padEnd(18)}  ${short(p.text)}` +
        (borrowed ? `  <- borrowed: the ${label(p.wanted)} slot has no question left` : ""),
    );
  }
  return lines;
}

/** `unused` is how many approved questions are not in any daily set yet, by difficulty, before this run. */
export function formatSchedule(result: ScheduleResult, from: string, days: number, unused: Map<number, number>): string {
  const out: string[] = [];
  if (result.dryRun) out.push("DRY RUN: nothing was written.", "");
  out.push("Slot is the ramp position's difficulty; the next column is the question's own difficulty.", "");
  for (const set of result.planned) out.push(...formatSet(set), "");

  const borrows = result.planned.flatMap((s) => s.picks).filter((p) => p.difficulty !== p.wanted).length;
  out.push(`Daily sets from ${from} for ${days} day${days === 1 ? "" : "s"}`);
  out.push(`  ${result.dryRun ? "would create" : "created     "}  ${result.planned.length}`);
  out.push(`  existing      ${result.existing.length}  (left alone)`);
  out.push(`  skipped       ${result.skipped.length}`);
  for (const s of result.skipped) out.push(`    ${s.date}: ${s.reason}`);
  out.push(`  borrowed      ${borrows}  (slots filled from another difficulty)`);
  if (result.warnings.length) {
    out.push("", `Warnings (${result.warnings.length}):`, ...result.warnings.map((w) => `  ${w}`));
  }

  // In a real run the sets are already in the database, so `unused` already excludes them.
  const left = new Map(unused);
  if (result.dryRun) {
    for (const p of result.planned.flatMap((s) => s.picks)) left.set(p.difficulty, (left.get(p.difficulty) ?? 0) - 1);
  }
  const show = (m: Map<number, number>) =>
    [1, 2, 3, 4].map((d) => `${label(d)} ${m.get(d) ?? 0}`).join(", ");
  out.push("");
  if (result.dryRun) {
    out.push(`Unused approved questions now:        ${show(unused)}`);
    out.push(`Unused approved questions after plan: ${show(left)}`);
  } else {
    out.push(`Unused approved questions left: ${show(left)}`);
  }
  return out.join("\n");
}
