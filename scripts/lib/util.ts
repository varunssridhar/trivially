export function count<K extends string>(m: Map<K, number>, k: K) {
  m.set(k, (m.get(k) ?? 0) + 1);
}

/** " (ambiguous 3, dull 5)", or "" when there is nothing to break down. */
export const breakdown = (m: Map<string, number>) =>
  m.size ? ` (${[...m].map(([k, v]) => `${k} ${v}`).join(", ")})` : "";

/** Run fn over items with at most `size` in flight. */
export async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) await fn(items[next++]!);
    }),
  );
}

/** pnpm passes a literal "--" through to scripts, so accept flags with or without it. */
export const scriptArgs = () => process.argv.slice(2).filter((a) => a !== "--");

/** Drizzle's "Failed query" message dumps every parameter and hides the reason, which is in `cause`. */
export function describeError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  if (err.message.startsWith("Failed query") && err.cause instanceof Error) {
    return `Database query failed: ${err.cause.message}`;
  }
  return err.message;
}
