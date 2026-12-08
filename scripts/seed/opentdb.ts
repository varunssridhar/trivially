import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { OPENTDB_CATEGORIES, OPENTDB_CATEGORY_IDS } from "./categories";
import type { Candidate, OpenTdbQuestion } from "./types";

const API = "https://opentdb.com/api.php";
/** Open Trivia DB allows 1 request per 5 seconds per IP. The extra half second is margin. */
const MIN_GAP_MS = 5500;
/** Open Trivia DB returns an error if you ask for more than a category holds, so step down. */
const AMOUNTS = [50, 30, 20, 10, 5];

export const CACHE_DIR = path.resolve("data/cache/opentdb");

interface ApiResponse {
  response_code: number;
  results?: Record<string, string | string[]>[];
}

let lastRequestAt = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function paced(url: string): Promise<ApiResponse> {
  const wait = lastRequestAt + MIN_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
  const res = await fetch(url);
  if (res.status === 429) return { response_code: 5 };
  if (!res.ok) throw new Error(`Open Trivia DB returned HTTP ${res.status} for ${url}`);
  return (await res.json()) as ApiResponse;
}

const b64 = (s: string) => Buffer.from(s, "base64").toString("utf8");

function decodeQuestion(r: Record<string, string | string[]>): OpenTdbQuestion {
  const str = (k: string) => b64(r[k] as string);
  return {
    type: str("type"),
    difficulty: str("difficulty"),
    category: str("category"),
    question: str("question").trim(),
    correct_answer: str("correct_answer").trim(),
    incorrect_answers: (r.incorrect_answers as string[]).map((a) => b64(a).trim()),
  };
}

/**
 * Fetch up to 50 multiple-choice questions for one category. The raw response is
 * cached, so a re-run does not call the API again (pass refresh to bypass the cache).
 */
export async function fetchCategory(
  categoryId: number,
  opts: { refresh?: boolean; log?: (m: string) => void } = {},
): Promise<{ questions: OpenTdbQuestion[]; fromCache: boolean }> {
  await mkdir(CACHE_DIR, { recursive: true });

  if (!opts.refresh) {
    for (const amount of AMOUNTS) {
      const file = path.join(CACHE_DIR, `${categoryId}-${amount}.json`);
      if (existsSync(file)) {
        const cached = JSON.parse(await readFile(file, "utf8")) as ApiResponse;
        return { questions: (cached.results ?? []).map(decodeQuestion), fromCache: true };
      }
    }
  }

  for (const amount of AMOUNTS) {
    const url = `${API}?amount=${amount}&category=${categoryId}&type=multiple&encode=base64`;
    let body: ApiResponse | undefined;
    for (let attempt = 0; attempt < 5; attempt++) {
      body = await paced(url);
      if (body.response_code !== 5) break;
      opts.log?.(`  rate limited, waiting before retrying category ${categoryId}`);
      await sleep(6000 * (attempt + 1));
    }
    if (!body || body.response_code === 5) {
      throw new Error(`Open Trivia DB kept rate limiting category ${categoryId}`);
    }
    if (body.response_code === 1) continue; // not enough questions: ask for fewer
    if (body.response_code !== 0) {
      throw new Error(`Open Trivia DB response_code ${body.response_code} for category ${categoryId}`);
    }
    await writeFile(path.join(CACHE_DIR, `${categoryId}-${amount}.json`), JSON.stringify(body, null, 2));
    return { questions: (body.results ?? []).map(decodeQuestion), fromCache: false };
  }
  return { questions: [], fromCache: false };
}

/** Stable id for a source question, since Open Trivia DB does not provide one. */
export function sourceIdFor(categoryId: number, q: OpenTdbQuestion): string {
  return createHash("sha1")
    .update(`${categoryId}|${q.question}|${q.correct_answer}`)
    .digest("hex")
    .slice(0, 16);
}

export function toCandidate(categoryId: number, q: OpenTdbQuestion): Candidate {
  return {
    sourceId: sourceIdFor(categoryId, q),
    category: OPENTDB_CATEGORIES[categoryId]!,
    difficultyHint: q.difficulty,
    originalText: q.question,
    correctAnswer: q.correct_answer,
    wrongAnswers: q.incorrect_answers,
  };
}

export { OPENTDB_CATEGORY_IDS };
