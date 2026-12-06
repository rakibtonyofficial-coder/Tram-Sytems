import styles from "./proposal.module.css";

export default function ProposalNotFound() {
  return (
    <main className={styles.page}>
      <article className={styles.sheet} style={{ textAlign: "center" }}>
        <p className={styles.docTitle}>Proposal</p>
        <h1 className={styles.business}>This proposal is not available</h1>
        <p style={{ color: "#4c465c", fontSize: 14 }}>
          The link may be invalid, or the proposal has not been sent yet. If
          you received this link from us, please contact us and we will resend
          it.
        </p>
      </article>
    </main>
  );
}
