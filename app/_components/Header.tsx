import { Mark, Tally } from "./icons";
import styles from "./header.module.css";

export function Header({ streak }: { streak: number }) {
  return (
    <header className={styles.header}>
      <div className={styles.brand}>
        <Mark />
        TRIVIALLY
      </div>
      <div className={styles.pill} role="img" aria-label={`${streak}-day streak`}>
        <Tally />
        <span>{streak}</span>
      </div>
    </header>
  );
}
