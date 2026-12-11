"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { difficulty } from "@/web/difficulty";
import type { FinalView, QuestionPayload, Ruling } from "@/web/types";
import { appealAction, flagAction, submitAnswerAction } from "../actions";
import { Bulb } from "./Bulb";
import { FinalScore } from "./FinalScore";
import { Back } from "./icons";
import styles from "./play.module.css";

type Step =
  | { phase: "question"; question: QuestionPayload; results: boolean[] }
  | {
      phase: "result";
      question: QuestionPayload;
      results: boolean[];
      answer: string;
      ruling: Ruling;
      next: QuestionPayload | null;
      final: FinalView | null;
    }
  | { phase: "final"; final: FinalView };

const TRY_AGAIN = "That didn't go through. Try again.";

interface Props {
  roundId: string;
  total: number;
  results: boolean[];
  question: QuestionPayload;
}

/**
 * Screens 5 and 6. The browser holds only the current question; each answer's response brings the
 * reveal and the next one. Actions don't re-render the page, so this state survives them.
 */
export function PlayRound({ roundId, total, results, question }: Props) {
  const [step, setStep] = useState<Step>({ phase: "question", question, results });
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState("");

  if (step.phase === "final") return <FinalScore final={step.final} />;

  async function send(answer: string) {
    if (step.phase !== "question" || pending) return;
    setPending(true);
    setProblem("");
    const response = await submitAnswerAction({ roundId, position: step.question.position, answer }).catch(
      () => ({ ok: false, error: "failed" }) as const,
    );
    if (!response.ok) {
      // A stale screen (answered in another tab, say) reloads at the round's real position.
      if (response.error === "stale") return window.location.assign("/play");
      setProblem(TRY_AGAIN);
      setPending(false);
      return;
    }
    const { ruling, next, final } = response;
    setStep({ phase: "result", question: step.question, results: [...step.results, ruling.correct], answer, ruling, next, final });
    setPending(false);
  }

  function advance() {
    if (step.phase !== "result") return;
    if (step.next) setStep({ phase: "question", question: step.next, results: step.results });
    else if (step.final) setStep({ phase: "final", final: step.final });
    else window.location.assign("/play");
  }

  const { position } = step.question;
  const roundLabel = `Round ${position} of ${total}`;

  return (
    <main className="column">
      <p className="sr-only" aria-live="assertive">
        {step.phase === "result" ? (step.ruling.correct ? "Correct" : "Wrong") : ""}
      </p>

      <header className={step.phase === "question" ? styles.header : styles.headerCentered}>
        {step.phase === "question" && (
          <Link href="/" className={styles.back} aria-label="Back to home">
            <Back />
          </Link>
        )}
        <h1>{roundLabel}</h1>
        {step.phase === "question" && <span className={styles.spacer} />}
      </header>

      <div className={styles.bar} aria-hidden="true">
        {Array.from({ length: total }, (_, i) => {
          const result = step.results[i];
          const style =
            result === undefined ? (i === position - 1 ? styles.now : styles.later) : result ? styles.right : styles.wrong;
          return <i key={i} className={style} />;
        })}
      </div>

      {step.phase === "question" ? (
        <Question key={position} question={step.question} pending={pending} problem={problem} onAnswer={send} />
      ) : (
        <Result key={position} roundId={roundId} step={step} last={position === total} onNext={advance} />
      )}
    </main>
  );
}

function Question({
  question,
  pending,
  problem,
  onAnswer,
}: {
  question: QuestionPayload;
  pending: boolean;
  problem: string;
  onAnswer: (answer: string) => void;
}) {
  const [answer, setAnswer] = useState("");
  const tier = difficulty(question.difficulty);

  function lockIn(event: FormEvent) {
    event.preventDefault();
    if (answer.trim()) onAnswer(answer);
  }

  return (
    <>
      <div className={styles.tier}>
        <Bulb tier={question.difficulty} size={56} decorative />
        <div>
          <p className={`label ${styles.category}`}>
            {question.category} · {tier.label}
          </p>
          <p className={styles.tagline}>{tier.tagline}</p>
        </div>
      </div>

      <section className={`paper ${styles.sheet}`}>
        <h2 id="question">{question.text}</h2>
        <form onSubmit={lockIn}>
          <label className="label" htmlFor="answer">
            Your answer
          </label>
          <input
            id="answer"
            type="text"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            readOnly={pending}
            autoFocus
            maxLength={200}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            aria-describedby="question answer-hint"
          />
          <p id="answer-hint" className={styles.hint}>
            Spelling doesn&apos;t have to be perfect.
          </p>
          <button type="submit" className="button" disabled={pending || !answer.trim()}>
            {pending ? "Checking…" : "Lock it in"}
          </button>
        </form>
      </section>

      <button type="button" className={styles.pass} disabled={pending} onClick={() => onAnswer("")}>
        No idea. Pass.
      </button>
      <p className={styles.problem} role="alert">
        {problem}
      </p>
    </>
  );
}

function Result({
  roundId,
  step,
  last,
  onNext,
}: {
  roundId: string;
  step: Extract<Step, { phase: "result" }>;
  last: boolean;
  onNext: () => void;
}) {
  const { ruling, answer } = step;
  const next = useRef<HTMLButtonElement>(null);
  const [noted, setNoted] = useState({ appeal: false, flag: false });
  const [problem, setProblem] = useState("");

  // So Enter goes straight on to the next question.
  useEffect(() => next.current?.focus(), []);

  async function note(kind: "appeal" | "flag") {
    if (noted[kind]) return;
    setProblem("");
    const action = kind === "appeal" ? appealAction : flagAction;
    const { ok } = await action({ roundId, position: ruling.position }).catch(() => ({ ok: false }));
    if (ok) setNoted((now) => ({ ...now, [kind]: true }));
    else setProblem(TRY_AGAIN);
  }

  return (
    <>
      <section className={`paper ${styles.reveal}`}>
        <p className={`label ${styles.quietLabel}`}>You wrote</p>
        <p className={answer.trim() ? styles.wrote : styles.passed}>{answer.trim() ? answer : "Nothing. You passed."}</p>
        <p className={`${styles.stamp} ${ruling.correct ? styles.stampRight : styles.stampWrong}`} aria-hidden="true">
          {ruling.correct ? "Correct" : "Wrong"}
        </p>
        <div className={styles.verdict}>
          <p>
            <span className={styles.quiet}>Answer:</span> <strong>{ruling.canonicalAnswer}</strong>
          </p>
          <p className={styles.reason}>{ruling.reason}</p>
        </div>
      </section>

      {ruling.whyFact && (
        <section className={`chalkboard ${styles.host}`}>
          <h2>The host adds…</h2>
          <p>{ruling.whyFact}</p>
        </section>
      )}

      <div className={styles.after}>
        <button ref={next} type="button" className="button" onClick={onNext}>
          {last ? "See my score" : "Next question"}
        </button>
        <p className={styles.noted} role="status">
          {problem || (noted.appeal || noted.flag ? "Noted. The host will review it." : "")}
        </p>
        <div>
          <button type="button" className="text-button" aria-disabled={noted.appeal} onClick={() => note("appeal")}>
            {noted.appeal ? "Appealed" : "Appeal the call"}
          </button>
          <button type="button" className="text-button text-button-quiet" aria-disabled={noted.flag} onClick={() => note("flag")}>
            {noted.flag ? "Flagged" : "Flag this question"}
          </button>
        </div>
      </div>
    </>
  );
}
