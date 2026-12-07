import styles from "./ui.module.css";

/**
 * Small "SOON" pill for planned features. It is a label only —
 * never a link or a button — so upcoming work is announced
 * honestly instead of being faked with dead controls.
 */
export default function SoonBadge() {
  return (
    <span className={styles.soonBadge} aria-label="Coming soon">
      SOON
    </span>
  );
}
