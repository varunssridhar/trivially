import { Phone } from "./icons";
import styles from "./home.module.css";

/** The text opt-in, not built yet. It is a label, not a control. */
export function TextRow({ children }: { children: string }) {
  return (
    <p className={styles.textRow}>
      <Phone />
      <span>{children}</span>
      <span className={styles.soon}>soon</span>
    </p>
  );
}
