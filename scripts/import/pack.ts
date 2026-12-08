/** The question-pack format. Documented for authors in data/packs/README.md. */
import { createHash } from "node:crypto";
import { z } from "zod";
import { normalizeAnswer, uniqueAnswers } from "../lib/normalize";
import { CATEGORIES } from "../seed/categories";

const text = z.string().trim().min(1);

const QuestionSchema = z
  .strictObject({
    text,
    canonical_answer: text,
    accepted_answers: z.array(text).min(1).max(6),
    category: z.enum(CATEGORIES),
    difficulty: z.int().min(1).max(4),
    source_url: z.url({ protocol: /^https?$/ }).nullable().default(null),
    as_of: z.iso.date().nullable().default(null),
    time_sensitive: z.boolean().default(false),
    why_fact: text.nullable().default(null),
  })
  .transform((q, ctx) => {
    // The stored list always includes the canonical answer, first.
    const accepted = uniqueAnswers(q.canonical_answer, q.accepted_answers);
    if (accepted.length > 6) {
      ctx.addIssue({
        code: "custom",
        path: ["accepted_answers"],
        message: "more than 6 answers once the canonical answer is included",
      });
    }
    if (q.time_sensitive && !q.as_of) {
      ctx.addIssue({ code: "custom", path: ["as_of"], message: "required when time_sensitive is true" });
    }
    return { ...q, accepted_answers: accepted };
  });

const PackSchema = z.strictObject({
  name: text,
  author: text,
  questions: z.array(QuestionSchema).min(1),
});

export type Pack = z.infer<typeof PackSchema>;
export type PackQuestion = Pack["questions"][number];

export function parsePack(raw: string): { ok: true; pack: Pack } | { ok: false; errors: string[] } {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (err) {
    return { ok: false, errors: [`not valid JSON: ${(err as Error).message}`] };
  }
  const result = PackSchema.safeParse(json);
  if (result.success) return { ok: true, pack: result.data };
  return {
    ok: false,
    errors: result.error.issues.map((i) => {
      const where = i.path.map((p) => (typeof p === "number" ? `[${p}]` : `.${String(p)}`)).join("");
      return `${where.replace(/^\./, "") || "pack"}: ${i.message}`;
    }),
  };
}

/** Two questions are duplicates when their text matches, ignoring case, accents and punctuation. */
export const questionKey = (questionText: string) => normalizeAnswer(questionText);

export const sourceIdFor = (questionText: string) =>
  createHash("sha1").update(questionKey(questionText)).digest("hex").slice(0, 16);

/** Drop questions already in the database, and repeats within the pack. */
export function splitDuplicates(questions: PackQuestion[], existingTexts: Iterable<string>) {
  const seen = new Set(Array.from(existingTexts, questionKey));
  const fresh: PackQuestion[] = [];
  const duplicates: PackQuestion[] = [];
  for (const q of questions) {
    const key = questionKey(q.text);
    if (seen.has(key)) duplicates.push(q);
    else fresh.push(q);
    seen.add(key);
  }
  return { fresh, duplicates };
}
