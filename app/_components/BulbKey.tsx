"use client";

import { useEffect, useRef } from "react";
import { BULB_KEY_COOKIE, LONG_LIVED_SECONDS } from "@/web/cookies";
import { DIFFICULTIES, difficulty } from "@/web/difficulty";
import { Bulb } from "./Bulb";
import styles from "./bulb-key.module.css";

/**
 * The bottom sheet and the button that opens it: "?" on the home screen, or, given a `tier`, that question's
 * own bulb (its plain label is the button's name). With `autoOpen` the sheet also opens by itself, once.
 */
export function BulbKey({ autoOpen = false, tier }: { autoOpen?: boolean; tier?: number }) {
  const sheet = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!autoOpen || sheet.current?.open) return;
    sheet.current?.showModal();
    document.cookie = `${BULB_KEY_COOKIE}=1; max-age=${LONG_LIVED_SECONDS}; path=/; samesite=lax`;
  }, [autoOpen]);

  return (
    <>
      {tier === undefined ? (
        <button type="button" className={styles.open} aria-label="What the bulbs mean" onClick={() => sheet.current?.showModal()}>
          <span aria-hidden="true">?</span>
        </button>
      ) : (
        <button
          type="button"
          className={styles.bulb}
          aria-label={difficulty(tier).label}
          aria-haspopup="dialog"
          onClick={() => sheet.current?.showModal()}
        >
          <Bulb tier={tier} size={56} decorative />
        </button>
      )}
      <dialog ref={sheet} className={`paper ${styles.sheet}`} aria-labelledby="bulb-key-title">
        <div className={styles.handle} />
        <div className={styles.intro}>
          <h2 id="bulb-key-title">How hard is it?</h2>
          <p>The brighter the bulb, the fewer people get it.</p>
        </div>
        <ul>
          {DIFFICULTIES.map((tier, i) => (
            <li key={tier.label}>
              <Bulb tier={i + 1} size={48} decorative />
              <div>
                <div className={styles.names}>
                  <span className={styles.name}>{tier.label}</span>
                  <span className={styles.tagline}>{tier.tagline}</span>
                </div>
                <span className={styles.description}>{tier.description}</span>
              </div>
            </li>
          ))}
        </ul>
        <p className={styles.footnote}>
          New questions start with our best guess. Once enough people have played one, its bulb is set by how many
          actually got it right.
        </p>
        <form method="dialog">
          <button className="button">Got it</button>
        </form>
      </dialog>
    </>
  );
}
