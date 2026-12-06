"use client";

import styles from "./proposal.module.css";

export default function PrintButton() {
  return (
    <button
      type="button"
      className={`${styles.btn} ${styles.btnPrint} ${styles.noPrint}`}
      onClick={() => window.print()}
    >
      Print / Save as PDF
    </button>
  );
}
