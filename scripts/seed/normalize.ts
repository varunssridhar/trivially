/**
 * Normalize an answer for comparison: lowercase, no accents, "&" as "and",
 * punctuation removed, leading article dropped, whitespace collapsed.
 */
export function normalizeAnswer(raw: string): string {
  const s = raw
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return s.replace(/^(the|a|an) /, "");
}

export function matchesAny(answer: string, accepted: readonly string[]): boolean {
  const n = normalizeAnswer(answer);
  if (n === "") return false;
  return accepted.some((a) => normalizeAnswer(a) === n);
}
