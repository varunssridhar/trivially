"use client";

import { useState } from "react";
import styles from "./home.module.css";

/** Free play isn't built yet: tapping either of these says so and changes nothing. */
const SOON = "Free play opens soon";

export function ModeToggle() {
  const [tapped, setTapped] = useState(false);
  return (
    <div className={styles.mode}>
      <div className={styles.toggle} role="group" aria-label="Game mode">
        <button type="button" className={styles.toggleOn} aria-pressed="true" onClick={() => setTapped(false)}>
          Daily 5
        </button>
        <button type="button" className={styles.toggleOff} aria-pressed="false" onClick={() => setTapped(true)}>
          Free play
        </button>
      </div>
      <p className={styles.note} role="status">
        {tapped ? SOON : ""}
      </p>
    </div>
  );
}

export function FreePlayCard() {
  const [tapped, setTapped] = useState(false);
  return (
    <section className={styles.freePlay}>
      <div>
        <h2>Still thirsty?</h2>
        <p>Pick a category and a difficulty for a round of 10. Doesn&apos;t touch your streak.</p>
      </div>
      <button type="button" className="button" onClick={() => setTapped(true)}>
        Free play round
      </button>
      <p className={styles.note} role="status">
        {tapped ? SOON : ""}
      </p>
    </section>
  );
}
