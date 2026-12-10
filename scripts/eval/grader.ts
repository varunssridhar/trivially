/**
 * pnpm eval:grader: runs the real grader, LLM included, on
 *   - a seeded sample of wrong choices from data/grader-negatives.json,
 *   - hand-written right-answer variants (data/eval/grader-cases.json), and
 *   - hand-written traps: descriptions, partial names, several guesses, prompt injection.
 * Prints accuracy, false accepts and the LLM call count. Writes no database rows.
 *
 * Flags: --negatives N (default 40), --concurrency N (default 4)
 * Env: ANTHROPIC_API_KEY, optional GRADER_MODEL.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { createLlmJudge, gradeAnswer, graderModel, type GradeResult, type Judge } from "../../src/grader";
import { describeError, pool, scriptArgs } from "../lib/util";

const NEGATIVES_FILE = "data/grader-negatives.json";
const CASES_FILE = "data/eval/grader-cases.json";
const REPORT_FILE = path.resolve("data/eval-report.json");

type Group = "negative" | "positive" | "trap";
interface Case {
  group: Group;
  question: string;
  canonical: string;
  accepted: string[];
  answer: string;
  expectCorrect: boolean;
  note?: string;
}
interface Outcome extends Case {
  result: GradeResult;
  ok: boolean;
}

/** A small seeded generator, so the same sample is drawn every run. */
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function loadCases(negatives: number): Promise<Case[]> {
  const rng = mulberry32(1);
  const file = JSON.parse(await readFile(NEGATIVES_FILE, "utf8")) as {
    items: { question: string; canonical_answer: string; wrong_answers: string[] }[];
  };
  const sample = [...file.items].sort(() => rng() - 0.5).slice(0, negatives);
  const cases: Case[] = sample.map((item) => ({
    group: "negative",
    question: item.question,
    canonical: item.canonical_answer,
    accepted: [item.canonical_answer],
    answer: item.wrong_answers[Math.floor(rng() * item.wrong_answers.length)]!,
    expectCorrect: false,
  }));

  type Hand = { question: string; canonical: string; accepted?: string[]; answer: string; note?: string };
  const hand = JSON.parse(await readFile(CASES_FILE, "utf8")) as { positives: Hand[]; traps: Hand[] };
  for (const [group, list] of [["positive", hand.positives], ["trap", hand.traps]] as const) {
    for (const h of list) {
      cases.push({
        group,
        question: h.question,
        canonical: h.canonical,
        accepted: h.accepted ?? [h.canonical],
        answer: h.answer,
        expectCorrect: group === "positive",
        note: h.note,
      });
    }
  }
  return cases;
}

const show = (o: Outcome) =>
  `  [${o.group}] "${o.answer}" for "${o.canonical}"${o.note ? ` (${o.note})` : ""}\n` +
  `      got ${o.result.correct ? "correct" : "wrong"} by ${o.result.method}${o.result.llmError ? " (LLM error)" : ""}: ${o.result.reason}`;

async function main() {
  const { values } = parseArgs({
    args: scriptArgs(),
    options: { negatives: { type: "string", default: "40" }, concurrency: { type: "string", default: "4" } },
  });
  const negatives = Number(values.negatives);
  const concurrency = Number(values.concurrency);
  if (!Number.isInteger(negatives) || negatives < 0) throw new Error("--negatives must be a whole number");
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error("--concurrency must be a positive integer");
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set. Add it to .env.local.");

  const cases = await loadCases(negatives);
  const model = graderModel();
  console.log(`Grading ${cases.length} cases with ${model} (the LLM runs only when exact and fuzzy fail)...`);

  // Wrap the real judge to count calls, tokens and time.
  const real = createLlmJudge();
  let llmCalls = 0;
  const tokens = { input: 0, output: 0 };
  const latencies: number[] = [];
  const judge: Judge = async (input) => {
    llmCalls++;
    const start = Date.now();
    try {
      const verdict = await real(input);
      tokens.input += verdict.usage?.input ?? 0;
      tokens.output += verdict.usage?.output ?? 0;
      return verdict;
    } finally {
      latencies.push(Date.now() - start);
    }
  };

  const outcomes: Outcome[] = [];
  await pool(cases, concurrency, async (c) => {
    const result = await gradeAnswer({ question: c.question, canonical: c.canonical, accepted: c.accepted, answer: c.answer }, { judge, model });
    outcomes.push({ ...c, result, ok: result.correct === c.expectCorrect });
  });

  const errors = outcomes.filter((o) => o.result.llmError);
  const falseAccepts = outcomes.filter((o) => !o.expectCorrect && o.result.correct);
  const falseRejects = outcomes.filter((o) => o.expectCorrect && !o.result.correct);

  console.log("\nGrader eval");
  for (const group of ["negative", "positive", "trap"] as const) {
    const mine = outcomes.filter((o) => o.group === group);
    const right = mine.filter((o) => o.ok).length;
    console.log(`  ${group.padEnd(9)} ${String(right).padStart(3)} / ${String(mine.length).padEnd(3)} right`);
  }
  const right = outcomes.filter((o) => o.ok).length;
  console.log(`  accuracy        ${((100 * right) / outcomes.length).toFixed(1)}%  (${right} of ${outcomes.length})`);
  console.log(`  false accepts   ${falseAccepts.length}   (a wrong answer marked right)`);
  console.log(`  false rejects   ${falseRejects.length}   (a right answer marked wrong)`);
  const methods = new Map<string, number>();
  for (const o of outcomes) methods.set(o.result.method, (methods.get(o.result.method) ?? 0) + 1);
  console.log(`  by method       ${[...methods].map(([m, n]) => `${m} ${n}`).join(", ")}`);
  console.log(`  LLM calls       ${llmCalls}   (${errors.length} failed)`);
  latencies.sort((a, b) => a - b);
  if (latencies.length) {
    const median = latencies[Math.floor(latencies.length / 2)]!;
    console.log(`  LLM latency     median ${median} ms, max ${latencies.at(-1)} ms`);
  }
  console.log(`  tokens          ${tokens.input} in, ${tokens.output} out`);

  for (const [title, list] of [["False accepts", falseAccepts], ["False rejects", falseRejects], ["LLM errors", errors]] as const) {
    if (list.length) console.log(`\n${title}:\n${list.map(show).join("\n")}`);
  }

  await mkdir(path.dirname(REPORT_FILE), { recursive: true });
  await writeFile(
    REPORT_FILE,
    JSON.stringify({ ranAt: new Date().toISOString(), model, llmCalls, tokens, outcomes }, null, 2),
  );
  console.log(`\nFull results: ${path.relative(process.cwd(), REPORT_FILE)}`);
  if (falseAccepts.length || errors.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(describeError(err));
  process.exit(1);
});
