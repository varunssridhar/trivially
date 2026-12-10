/**
 * Normalize an answer for comparison: lowercase, no accents, "&" as "and", apostrophes and other
 * punctuation removed, spelled-out numbers as digits, leading article dropped, whitespace collapsed.
 */

const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
};
const TEENS: Record<string, number> = {
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const SCALES: Record<string, number> = { thousand: 1_000, million: 1_000_000 };

const has = (table: Record<string, number>, word: string | undefined): word is string =>
  word !== undefined && Object.hasOwn(table, word);
const isDigitWord = (word: string | undefined): word is string => has(UNITS, word) && word !== "zero";

/** 0 to 99 starting at token i: "forty two", "nineteen", "seven". */
function underHundred(t: string[], i: number): { value: number; next: number } | null {
  const w = t[i];
  if (has(TENS, w)) {
    const unit = t[i + 1];
    return isDigitWord(unit)
      ? { value: TENS[w]! + UNITS[unit]!, next: i + 2 }
      : { value: TENS[w]!, next: i + 1 };
  }
  if (has(TEENS, w)) return { value: TEENS[w]!, next: i + 1 };
  if (has(UNITS, w)) return { value: UNITS[w]!, next: i + 1 };
  return null;
}

/** 0 to 999 starting at token i: "five", "two hundred and one", a bare "hundred". */
function group(t: string[], i: number): { value: number; next: number } | null {
  let p = i;
  let value = 0;
  let hundreds = false;
  if (isDigitWord(t[p]) && t[p + 1] === "hundred") {
    value = UNITS[t[p]!]! * 100;
    p += 2;
    hundreds = true;
  } else if (t[p] === "hundred") {
    value = 100;
    p += 1;
    hundreds = true;
  }
  const afterAnd = hundreds && t[p] === "and" ? p + 1 : p;
  const rest = underHundred(t, afterAnd);
  if (rest && !(hundreds && rest.value === 0)) return { value: value + rest.value, next: rest.next };
  return hundreds ? { value, next: p } : null;
}

/** A whole number up to 999,999,999 starting at token i: "two thousand twenty four". */
function number(t: string[], i: number): { value: number; next: number } | null {
  let p = i;
  let total = 0;
  let lastScale = Infinity;
  let any = false;
  for (;;) {
    // "a thousand" has no group of its own in front of the scale.
    const g = has(SCALES, t[p]) ? { value: 1, next: p } : group(t, p);
    if (!g) break;
    const scale = has(SCALES, t[g.next]) ? SCALES[t[g.next]!]! : undefined;
    any = true;
    if (scale !== undefined && scale < lastScale) {
      total += g.value * scale;
      lastScale = scale;
      p = g.next + 1;
      continue;
    }
    total += g.value;
    p = g.next;
    break;
  }
  return any ? { value: total, next: p } : null;
}

/** Spelled-out numbers become digits. Ordinals and spoken years ("nineteen eighty four") are left alone. */
function numberWordsToDigits(s: string): string {
  const t = s.split(" ");
  const out: string[] = [];
  for (let i = 0; i < t.length; ) {
    const n = number(t, i);
    if (n) {
      out.push(String(n.value));
      i = n.next;
    } else {
      out.push(t[i]!);
      i++;
    }
  }
  return out.join(" ");
}

export function normalizeAnswer(raw: string): string {
  const s = numberWordsToDigits(
    raw
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/['\u2018\u2019\u02bc]/g, "") // don't -> dont, O'Brien -> obrien
      .replace(/&/g, " and ")
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .replace(/\s+/g, " ")
      .trim(),
  );
  return s.replace(/^(the|a|an) /, "");
}

export function matchesAny(answer: string, accepted: readonly string[]): boolean {
  const n = normalizeAnswer(answer);
  if (n === "") return false;
  return accepted.some((a) => normalizeAnswer(a) === n);
}

/** The canonical answer first, then the other answers, without ones that normalize the same. */
export function uniqueAnswers(canonical: string, others: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const a of [canonical, ...others].map((x) => x.trim())) {
    const key = normalizeAnswer(a);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(a);
  }
  return out;
}
