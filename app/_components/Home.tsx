import Link from "next/link";
import { difficulty } from "@/web/difficulty";
import { formatDay } from "@/web/format";
import type { HomeView, ProgressRow } from "@/web/types";
import { startRoundAction } from "../actions";
import { Bulb } from "./Bulb";
import { BulbKey } from "./BulbKey";
import { Countdown } from "./Countdown";
import { Header } from "./Header";
import { Check, Chevron, Tally } from "./icons";
import { FreePlayCard, ModeToggle } from "./Soon";
import { StartButton } from "./StartButton";
import { TextRow } from "./TextRow";
import styles from "./home.module.css";

type View<K extends HomeView["kind"]> = Extract<HomeView, { kind: K }>;

export function Home({ view }: { view: HomeView }) {
  return (
    <main className="column">
      <Header streak={view.streak} />
      <ModeToggle />
      {view.kind === "closed" && <Closed />}
      {view.kind === "not_played" && <NotPlayed view={view} />}
      {view.kind === "in_progress" && <InProgress view={view} />}
      {view.kind === "done" && <Done view={view} />}
    </main>
  );
}

const Credit = () => <footer className={styles.credit}>Starter questions adapted from Open Trivia DB, CC BY-SA 4.0</footer>;

function Closed() {
  return (
    <>
      <section className={`chalkboard ${styles.board} ${styles.centered}`}>
        <h1>Bar&apos;s not open yet</h1>
        <p className={styles.aside}>The host is still writing tonight&apos;s questions. Check back soon.</p>
      </section>
      <TextRow>Get the 5 by text each morning</TextRow>
      <Credit />
    </>
  );
}

function NotPlayed({ view }: { view: View<"not_played"> }) {
  return (
    <>
      <section className={`chalkboard ${styles.board}`}>
        <div className={styles.boardTitle}>
          <h1>Tonight&apos;s lineup</h1>
          <BulbKey autoOpen={view.showBulbKey} />
        </div>
        <p className={styles.date}>{formatDay(view.date)}</p>
        <ol className={styles.lineup}>
          {view.lineup.map((slot) => (
            <li key={slot.position}>
              <Bulb tier={slot.difficulty} size={24} />
              <div>
                <span className={styles.category}>
                  {slot.position} · {slot.category}
                </span>
                <span className={slot.difficulty === 4 ? styles.taglineTop : styles.tagline}>
                  {difficulty(slot.difficulty).tagline}
                </span>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section className={`paper ${styles.start}`}>
        <p>Five questions, easy to nightmare. Type your answers; the host forgives bad spelling.</p>
        <form action={startRoundAction}>
          <StartButton />
        </form>
      </section>
      <TextRow>Get the 5 by text each morning</TextRow>
      <Credit />
    </>
  );
}

function Row({ row }: { row: ProgressRow }) {
  const name = `${row.position} · ${row.category}`;
  if (row.state === "current") {
    return (
      <li className={styles.current} aria-current="step">
        <Bulb tier={row.difficulty} size={26} />
        <span>{name}</span>
        <em>You&apos;re here</em>
      </li>
    );
  }
  if (row.state === "upcoming") {
    return (
      <li className={styles.upcoming}>
        <i className={styles.dotUpcoming} />
        <span>{name}</span>
      </li>
    );
  }
  const right = row.state === "right";
  return (
    <li className={styles.answered}>
      <i className={right ? styles.dotRight : styles.dotWrong}>{right && <Check />}</i>
      <span>{name}</span>
      <small>{right ? "Right" : "Wrong"}</small>
    </li>
  );
}

function InProgress({ view }: { view: View<"in_progress"> }) {
  return (
    <>
      <section className={`chalkboard ${styles.board}`}>
        <div className={styles.boardTitle}>
          <h1>Round in progress</h1>
          <span className={styles.count}>
            {view.answered}/{view.rows.length}
          </span>
        </div>
        <ol className={styles.progress}>
          {view.rows.map((row) => (
            <Row key={row.position} row={row} />
          ))}
        </ol>
      </section>
      <Link href="/play" className="button">
        Resume round
      </Link>
      {view.streakAtRisk && (
        <p className={styles.atRisk}>
          <Tally />
          <span>
            Finish by midnight to keep your <strong>{view.streak}-day streak</strong>.
          </span>
        </p>
      )}
    </>
  );
}

function Done({ view }: { view: View<"done"> }) {
  const spoken = view.results.map((right) => (right ? "right" : "wrong")).join(", ");
  return (
    <>
      <section className={`chalkboard ${styles.board} ${styles.centered}`}>
        <p className={styles.aside}>Bar&apos;s closed. Next round in</p>
        <h1 className={styles.countdown}>
          <Countdown ms={view.msToNextRound} />
        </h1>
      </section>
      <Link href="/play" className={`paper ${styles.tonight}`}>
        <div>
          <span className="label">Tonight</span>
          <span className={styles.tonightScore}>
            {view.score}/{view.total}
          </span>
        </div>
        <span className="sr-only">: {spoken}. See your scorecard.</span>
        <span className={styles.coasters} aria-hidden="true">
          {view.results.map((right, i) => (
            <i key={i} className={right ? styles.coasterRight : styles.coasterWrong} />
          ))}
        </span>
        <Chevron />
      </Link>
      <FreePlayCard />
      <TextRow>Get tomorrow&apos;s 5 by text</TextRow>
    </>
  );
}
