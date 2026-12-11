/** Small formatting helpers. No imports, so client components can use them. */

const parse = (date: string) => new Date(`${date}T12:00:00Z`);

const dayFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
const shortDayFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

/** "2026-12-07" as "Mon, Dec 7". */
export const formatDay = (date: string) => dayFormat.format(parse(date));
/** "2026-12-07" as "Dec 7". */
export const formatShortDay = (date: string) => shortDayFormat.format(parse(date));

/** "9h 12m", rounded up to the minute. */
export function formatCountdown(ms: number): string {
  const minutes = Math.max(0, Math.ceil(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

/** The text a player shares. Emoji are fine here: other apps render them. */
export function shareText(date: string, results: readonly boolean[]): string {
  const score = results.filter(Boolean).length;
  const line = results.map((right) => (right ? "🟢" : "⭕️")).join("");
  return `Trivially · ${formatShortDay(date)} · ${score}/${results.length}\n${line}`;
}

const SCORE_LINES = [
  "Tough crowd. Back tomorrow.",
  "On the board.",
  "Respectable.",
  "A solid table.",
  "So close to Ken.",
  "Ken is nervous.",
];

/** The host's aside next to the final score. */
export const scoreLine = (score: number) => SCORE_LINES[score] ?? SCORE_LINES[SCORE_LINES.length - 1]!;
