/**
 * pnpm seed: load Open Trivia DB, drop choice-only questions, rewrite the rest as
 * single-answer questions with Claude, verify them with a second model, and insert
 * them into the questions table.
 *
 * Flags:
 *   --target N        questions to end up with in the database (default 200)
 *   --dry-run         fetch (cached) and filter only: no LLM calls, no database
 *   --refresh         ignore the cached Open Trivia DB responses
 *   --concurrency N   parallel LLM calls (default 4)
 *
 * Env: DATABASE_URL, ANTHROPIC_API_KEY, optional SEED_MODEL and VERIFY_MODEL.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { createDb, schema } from "../../src/db";
import { CATEGORIES, OPENTDB_CATEGORY_IDS, type Category } from "./categories";
import { choiceOnlyReason } from "./filter";
import { isFatal, usage } from "../lib/claude";
import { applyQualityChecks, type BankQuestion } from "../lib/quality";
import { breakdown as fmt, count, describeError, pool, scriptArgs } from "../lib/util";
import { VERIFY_MODEL, verify, type Verdict } from "../lib/verify";
import { REWRITE_MODEL, rewriteQuestion, type RewriteResult } from "./llm";
import { fetchCategory, toCandidate } from "./opentdb";
import { sourceDifficulty, type Candidate } from "./types";

const SOURCE = "opentdb";
const LICENSE = "CC BY-SA 4.0";
const ATTRIBUTION = "Open Trivia DB (https://opentdb.com), CC BY-SA 4.0";
const NEGATIVES_FILE = path.resolve("data/grader-negatives.json");
const REPORT_FILE = path.resolve("data/seed-report.json");

type Ok = Extract<RewriteResult, { kind: "ok" }>;

interface Accepted {
  candidate: Candidate;
  rewrite: Ok;
  verdict: Verdict;
}

async function main() {
  const { values } = parseArgs({
    args: scriptArgs(),
    options: {
      target: { type: "string", default: "200" },
      "dry-run": { type: "boolean", default: false },
      refresh: { type: "boolean", default: false },
      concurrency: { type: "string", default: "4" },
    },
  });
  const target = Number(values.target);
  const concurrency = Number(values.concurrency);
  const dryRun = values["dry-run"];
  if (!Number.isInteger(target) || target < 1) throw new Error("--target must be a positive integer");
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error("--concurrency must be a positive integer");
  if (!dryRun && !process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set. Add it to .env.local, or use --dry-run.");
  }

  // 1. Fetch -----------------------------------------------------------------
  console.log(`Fetching ${OPENTDB_CATEGORY_IDS.length} Open Trivia DB categories (cached responses are reused)...`);
  const fetched = new Map<string, Candidate>();
  const filteredOut = new Map<string, number>();
  const kept: Candidate[] = [];
  let apiCalls = 0;
  for (const id of OPENTDB_CATEGORY_IDS) {
    const { questions, fromCache } = await fetchCategory(id, {
      refresh: values.refresh,
      log: console.log,
    });
    if (!fromCache) apiCalls++;
    for (const q of questions) {
      const c = toCandidate(id, q);
      if (fetched.has(c.sourceId)) continue;
      fetched.set(c.sourceId, c);
      // 2. Filter -------------------------------------------------------------
      const reason = choiceOnlyReason(q);
      if (reason) count(filteredOut, reason);
      else kept.push(c);
    }
    console.log(`  category ${id}: ${questions.length} questions${fromCache ? " (cache)" : ""}`);
  }
  const filteredTotal = [...filteredOut.values()].reduce((a, b) => a + b, 0);

  if (dryRun) {
    console.log("\nDry run: no LLM calls, no database.");
    console.log(`  API requests made   ${apiCalls}`);
    console.log(`  fetched             ${fetched.size}`);
    console.log(`  filtered out        ${filteredTotal}${fmt(filteredOut)}`);
    console.log(`  would go to the LLM ${kept.length}`);
    return;
  }

  // 3. Database: what is already there ---------------------------------------
  const { db, client } = createDb();
  try {
    const stored = await db
      .select({
        source: schema.questions.source,
        sourceId: schema.questions.sourceId,
        text: schema.questions.text,
        canonicalAnswer: schema.questions.canonicalAnswer,
      })
      .from(schema.questions);
    const existing = new Set(stored.filter((r) => r.source === SOURCE).map((r) => r.sourceId));
    const need = target - existing.size;
    if (need <= 0) {
      console.log(`\nThe database already has ${existing.size} ${SOURCE} questions (target ${target}). Nothing to do.`);
      return;
    }
    const fresh = kept.filter((c) => !existing.has(c.sourceId));

    // Queues per category, in a stable order.
    const queues = new Map<Category, Candidate[]>(CATEGORIES.map((c) => [c, []]));
    for (const c of fresh.sort((a, b) => a.sourceId.localeCompare(b.sourceId))) {
      queues.get(c.category as Category)!.push(c);
    }

    // 4. Rewrite + verify, one question per category per round -------------------
    console.log(
      `\nRewriting with ${REWRITE_MODEL}, verifying with ${VERIFY_MODEL}. Need ${need} more questions.`,
    );
    const accepted: Accepted[] = [];
    const perCategory = new Map<string, number>();
    const skipped = new Map<string, number>();
    const skipLog: { sourceId: string; question: string; reason: string; note: string }[] = [];
    let rewritten = 0;
    let errors = 0;
    let processed = 0;

    const processOne = async (c: Candidate) => {
      try {
        const r = await rewriteQuestion(c);
        processed++;
        if (r.kind === "skip") {
          count(skipped, r.reason);
          skipLog.push({ sourceId: c.sourceId, question: c.originalText, reason: r.reason, note: r.note });
          return;
        }
        rewritten++;
        const verdict = await verify({
          question: r.question,
          canonicalAnswer: r.canonicalAnswer,
          acceptedAnswers: r.acceptedAnswers,
          whyFact: r.whyFact,
        });
        accepted.push({ candidate: c, rewrite: r, verdict });
        count(perCategory, c.category);
      } catch (err) {
        if (isFatal(err)) throw err;
        errors++;
        console.warn(`  error on ${c.sourceId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    };

    const catCap = Math.ceil(target / CATEGORIES.length);
    let cap = catCap;
    let round = 0;
    while (accepted.length < need) {
      const active = CATEGORIES.filter(
        (c) => queues.get(c)!.length > 0 && (perCategory.get(c) ?? 0) < cap,
      );
      if (active.length === 0) {
        if (cap === Infinity) break;
        cap = Infinity; // some categories ran out of questions: let the others fill the gap
        continue;
      }
      const offset = round++ % active.length;
      const turn = [...active.slice(offset), ...active.slice(0, offset)].slice(0, need - accepted.length);
      await pool(
        turn.map((c) => queues.get(c)!.shift()!),
        concurrency,
        processOne,
      );
      process.stdout.write(`\r  ${accepted.length}/${need} kept, ${processed} processed`);
    }
    process.stdout.write("\n");

    // 5. Insert -------------------------------------------------------------------
    const bank: BankQuestion[] = [...stored];
    const toInsert = accepted.slice(0, need).map((a) => {
      const question = {
        text: a.rewrite.question,
        canonicalAnswer: a.rewrite.canonicalAnswer,
        acceptedAnswers: a.rewrite.acceptedAnswers,
      };
      const verdict = applyQualityChecks(a.verdict, question, bank);
      bank.push(question);
      return { ...a, verdict };
    });
    let inserted = 0;
    if (toInsert.length) {
      const rows = await db
        .insert(schema.questions)
        .values(
          toInsert.map((a) => ({
            text: a.rewrite.question,
            canonicalAnswer: a.rewrite.canonicalAnswer,
            acceptedAnswers: a.rewrite.acceptedAnswers,
            category: a.candidate.category,
            difficultyEstimate: a.rewrite.difficulty,
            source: SOURCE,
            sourceId: a.candidate.sourceId,
            license: LICENSE,
            attribution: ATTRIBUTION,
            originalText: a.candidate.originalText,
            sourceDifficulty: sourceDifficulty(a.candidate.difficultyHint),
            whyFact: a.verdict.whyFact,
            status: a.verdict.status,
          })),
        )
        .onConflictDoNothing({ target: [schema.questions.source, schema.questions.sourceId] })
        .returning({ sourceId: schema.questions.sourceId });
      inserted = rows.length;
      const insertedIds = new Set(rows.map((r) => r.sourceId));
      await writeNegatives(toInsert.filter((a) => insertedIds.has(a.candidate.sourceId)));
    }

    // 6. Report -----------------------------------------------------------------
    const approved = toInsert.filter((a) => a.verdict.status === "approved").length;
    const drafts = toInsert.filter((a) => a.verdict.status === "draft");
    const droppedFacts = toInsert.filter((a) => a.verdict.factDropped);
    await mkdir(path.dirname(REPORT_FILE), { recursive: true });
    await writeFile(
      REPORT_FILE,
      JSON.stringify(
        {
          ranAt: new Date().toISOString(),
          models: { rewrite: REWRITE_MODEL, verify: VERIFY_MODEL },
          drafts: drafts.map((a) => ({
            sourceId: a.candidate.sourceId,
            question: a.rewrite.question,
            acceptedAnswers: a.rewrite.acceptedAnswers,
            verifierAnswer: a.verdict.verifierAnswer,
            reason: a.verdict.draftReason,
          })),
          droppedFacts: droppedFacts.map((a) => ({
            sourceId: a.candidate.sourceId,
            fact: a.rewrite.whyFact,
            reason: a.verdict.factDropped,
          })),
          skipped: skipLog,
        },
        null,
        2,
      ),
    );

    const notProcessed = [...queues.values()].reduce((n, q) => n + q.length, 0);
    const skippedTotal = [...skipped.values()].reduce((a, b) => a + b, 0);
    console.log("\nSeed summary");
    console.log(`  fetched          ${fetched.size}${apiCalls === 0 ? " (all from cache)" : ` (${apiCalls} API requests)`}`);
    console.log(`  filtered out     ${filteredTotal}${fmt(filteredOut)}`);
    console.log(`  already in DB    ${existing.size}`);
    console.log(`  not processed    ${notProcessed}`);
    console.log(`  rewritten        ${rewritten}`);
    console.log(`  skipped          ${skippedTotal}${fmt(skipped)}`);
    if (errors) console.log(`  errors           ${errors} (re-run to retry them)`);
    console.log(`  approved         ${approved}`);
    console.log(`  draft            ${drafts.length}  (reasons in ${path.relative(process.cwd(), REPORT_FILE)})`);
    console.log(`  fact dropped     ${droppedFacts.length}`);
    console.log(`  inserted         ${inserted}`);
    console.log("  per category     " + CATEGORIES.map((c) => `${c} ${perCategory.get(c) ?? 0}`).join(", "));
    for (const [model, u] of usage) console.log(`  tokens ${model}: ${u.input} in, ${u.output} out`);
    if (inserted < need) {
      console.log(`\n  Only ${inserted} of ${need} needed questions could be added. Raise the supply with more fetches or re-run.`);
    }
  } finally {
    await client.end();
  }
}

/** Keep each question's original wrong choices for the grader's tests later. */
async function writeNegatives(items: Accepted[]) {
  type Entry = {
    source_id: string;
    category: string;
    question: string;
    canonical_answer: string;
    wrong_answers: string[];
  };
  const byId = new Map<string, Entry>();
  if (existsSync(NEGATIVES_FILE)) {
    const prev = JSON.parse(await readFile(NEGATIVES_FILE, "utf8")) as { items: Entry[] };
    for (const e of prev.items) byId.set(e.source_id, e);
  }
  for (const a of items) {
    byId.set(a.candidate.sourceId, {
      source_id: a.candidate.sourceId,
      category: a.candidate.category,
      question: a.rewrite.question,
      canonical_answer: a.rewrite.canonicalAnswer,
      wrong_answers: a.candidate.wrongAnswers,
    });
  }
  const sorted = [...byId.values()].sort((a, b) => a.source_id.localeCompare(b.source_id));
  await mkdir(path.dirname(NEGATIVES_FILE), { recursive: true });
  await writeFile(
    NEGATIVES_FILE,
    JSON.stringify({ source: SOURCE, license: LICENSE, attribution: ATTRIBUTION, items: sorted }, null, 2) + "\n",
  );
}

main().catch((err) => {
  console.error(describeError(err));
  process.exit(1);
});
