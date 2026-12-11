"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { difficulty } from "@/web/difficulty";
import { formatDay, scoreLine, shareText } from "@/web/format";
import type { FinalView } from "@/web/types";
import { Countdown } from "./Countdown";
import { Tally } from "./icons";
import styles from "./final.module.css";

/** Screen 7, with the answer review underneath its button. Only ever given a finished round. */
export function FinalScore({ final }: { final: FinalView }) {
  const [reviewing, setReviewing] = useState(false);
  const [toast, setToast] = useState("");
  const { date, score, total, items, streak, stat } = final;

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 2500);
    return () => clearTimeout(timer);
  }, [toast]);

  async function share() {
    const text = shareText(date, items.map((i) => i.correct));
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch (error) {
        if ((error as Error).name === "AbortError") return; // closed the share sheet
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setToast("Copied");
    } catch {
      setToast("Couldn't copy");
    }
  }

  return (
    <main className="column">
      <header className={styles.header}>
        <Link href="/">TRIVIALLY</Link>
        <p>{formatDay(date)}</p>
      </header>

      <section className={`paper ${styles.card}`}>
        <div className={styles.top}>
          <div>
            <p className="label">Final score</p>
            <h1>
              {score}/{total}
            </h1>
          </div>
          <p className={styles.line}>{scoreLine(score)}</p>
        </div>
        <ol className={styles.coasters}>
          {items.map((item) => (
            <li key={item.position}>
              <i className={item.correct ? styles.hit : styles.miss} />
              <span>{difficulty(item.difficulty).label}</span>
              <span className="sr-only">: {item.correct ? "right" : "wrong"}</span>
            </li>
          ))}
        </ol>
      </section>

      <ul className={styles.stats}>
        <li>
          <Tally width={34} />
          <strong>{streak.current}</strong>
          <span>Day streak</span>
        </li>
        <li>
          <strong>{streak.longest}</strong>
          <span>Best streak</span>
        </li>
        <li>
          <strong>{stat.kind === "last_question" ? `${stat.percent}%` : stat.count}</strong>
          <span>{stat.kind === "last_question" ? `Got question ${total}` : "Rounds played"}</span>
        </li>
      </ul>

      <div className={styles.actions}>
        <button type="button" className="button" onClick={share}>
          Share my scorecard
        </button>
        <button type="button" className="button-secondary" aria-expanded={reviewing} onClick={() => setReviewing(!reviewing)}>
          {reviewing ? "Hide answers" : "Review answers"}
        </button>
      </div>

      {reviewing && (
        <ol className={styles.review}>
          {items.map((item) => (
            <li key={item.position} className="paper">
              <p className={`label ${styles.meta}`}>
                {item.position} · {item.category} · {difficulty(item.difficulty).label}
              </p>
              <p className={styles.question}>{item.text}</p>
              <p className={styles.yours}>
                <span className="sr-only">You wrote: </span>
                {item.yourAnswer.trim() || "Passed"}
              </p>
              <p>
                Answer: <strong>{item.canonicalAnswer}</strong>
              </p>
              <p className={item.correct ? styles.markRight : styles.markWrong}>{item.correct ? "Correct" : "Wrong"}</p>
            </li>
          ))}
        </ol>
      )}

      <footer className={styles.footer}>
        <p>
          Next round in <Countdown ms={final.msToNextRound} />
        </p>
        <p>
          Text me tomorrow&apos;s 5 <span>soon</span>
        </p>
      </footer>

      <p className={styles.toast} role="status">
        {toast}
      </p>
    </main>
  );
}
