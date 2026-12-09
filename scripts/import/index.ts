/**
 * pnpm import:pack <file>: load a question pack (format: data/packs/README.md), run each
 * question through the same verify pass as the seed, and insert it.
 *
 * (Not "pnpm import": that is a built-in pnpm command, which would run instead.)
 *
 * Flags:
 *   --dry-run         validate the file only: no LLM calls, no database
 *   --concurrency N   parallel LLM calls (default 4)
 *
 * Env: DATABASE_URL, ANTHROPIC_API_KEY, optional VERIFY_MODEL.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { createDb, schema } from "../../src/db";
import { isFatal, usage } from "../lib/claude";
import { applyQualityChecks, type BankQuestion } from "../lib/quality";
import { describeError, pool, scriptArgs } from "../lib/util";
import { VERIFY_MODEL, verify, type Verdict } from "../lib/verify";
import { parsePack, sourceIdFor, splitDuplicates, type PackQuestion } from "./pack";

const SOURCE = "curated";
const LICENSE = "original";
const REPORT_FILE = path.resolve("data/import-report.json");

async function main() {
  const { values, positionals } = parseArgs({
    args: scriptArgs(),
    allowPositionals: true,
    options: {
      "dry-run": { type: "boolean", default: false },
      concurrency: { type: "string", default: "4" },
    },
  });
  const [file, ...extra] = positionals;
  if (!file || extra.length) throw new Error("Usage: pnpm import:pack <file> [--dry-run] [--concurrency N]");
  const concurrency = Number(values.concurrency);
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error("--concurrency must be a positive integer");

  const parsed = parsePack(await readFile(file, "utf8"));
  if (!parsed.ok) {
    throw new Error(`${file} is not a valid question pack. Nothing was imported.\n  ${parsed.errors.join("\n  ")}`);
  }
  const { pack } = parsed;
  console.log(`Pack "${pack.name}" by ${pack.author}: ${pack.questions.length} questions`);

  if (values["dry-run"]) {
    const { fresh, duplicates } = splitDuplicates(pack.questions, []);
    console.log("\nDry run: no LLM calls, no database (so duplicates already in it are not checked).");
    console.log(`  in pack                  ${pack.questions.length}`);
    console.log(`  duplicates within pack   ${duplicates.length}`);
    console.log(`  would go to verify       ${fresh.length}`);
    return;
  }

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set. Add it to .env.local, or use --dry-run.");
  }
  const { db, client } = createDb();
  try {
    const existing = await db
      .select({ text: schema.questions.text, canonicalAnswer: schema.questions.canonicalAnswer })
      .from(schema.questions);
    const { fresh, duplicates } = splitDuplicates(
      pack.questions,
      existing.map((r) => r.text),
    );

    console.log(`Verifying ${fresh.length} questions with ${VERIFY_MODEL}...`);
    const verified: { q: PackQuestion; verdict: Verdict }[] = [];
    let errors = 0;
    await pool(fresh, concurrency, async (q) => {
      try {
        const verdict = await verify({
          question: q.text,
          canonicalAnswer: q.canonical_answer,
          acceptedAnswers: q.accepted_answers,
          whyFact: q.why_fact,
          asOf: q.as_of,
        });
        verified.push({ q, verdict });
      } catch (err) {
        if (isFatal(err)) throw err;
        errors++;
        console.warn(`  error on "${q.text}": ${err instanceof Error ? err.message : String(err)}`);
      }
    });

    const bank: BankQuestion[] = [...existing];
    for (const v of verified) {
      const question = {
        text: v.q.text,
        canonicalAnswer: v.q.canonical_answer,
        acceptedAnswers: v.q.accepted_answers,
      };
      v.verdict = applyQualityChecks(v.verdict, question, bank);
      bank.push(question);
    }

    let inserted = 0;
    if (verified.length) {
      const rows = await db
        .insert(schema.questions)
        .values(
          verified.map(({ q, verdict }) => ({
            text: q.text,
            canonicalAnswer: q.canonical_answer,
            acceptedAnswers: q.accepted_answers,
            category: q.category,
            difficultyEstimate: q.difficulty,
            source: SOURCE,
            sourceId: sourceIdFor(q.text),
            license: LICENSE,
            attribution: pack.author,
            sourceUrl: q.source_url,
            asOf: q.as_of,
            timeSensitive: q.time_sensitive,
            whyFact: verdict.whyFact,
            status: verdict.status,
          })),
        )
        .onConflictDoNothing({ target: [schema.questions.source, schema.questions.sourceId] })
        .returning({ id: schema.questions.id });
      inserted = rows.length;
    }

    const drafts = verified.filter((v) => v.verdict.status === "draft");
    const droppedFacts = verified.filter((v) => v.verdict.factDropped);
    await mkdir(path.dirname(REPORT_FILE), { recursive: true });
    await writeFile(
      REPORT_FILE,
      JSON.stringify(
        {
          ranAt: new Date().toISOString(),
          pack: pack.name,
          models: { verify: VERIFY_MODEL },
          drafts: drafts.map(({ q, verdict }) => ({
            question: q.text,
            acceptedAnswers: q.accepted_answers,
            verifierAnswer: verdict.verifierAnswer,
            reason: verdict.draftReason,
          })),
          droppedFacts: droppedFacts.map(({ q, verdict }) => ({
            question: q.text,
            fact: q.why_fact,
            reason: verdict.factDropped,
          })),
          duplicates: duplicates.map((q) => q.text),
        },
        null,
        2,
      ),
    );

    console.log("\nImport summary");
    console.log(`  in pack          ${pack.questions.length}`);
    console.log(`  duplicates       ${duplicates.length} (skipped)`);
    if (errors) console.log(`  errors           ${errors} (re-run to retry them)`);
    console.log(`  approved         ${verified.length - drafts.length}`);
    console.log(`  draft            ${drafts.length}  (reasons in ${path.relative(process.cwd(), REPORT_FILE)})`);
    console.log(`  fact dropped     ${droppedFacts.length}`);
    console.log(`  inserted         ${inserted}`);
    for (const [model, u] of usage) console.log(`  tokens ${model}: ${u.input} in, ${u.output} out`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(describeError(err));
  process.exit(1);
});
