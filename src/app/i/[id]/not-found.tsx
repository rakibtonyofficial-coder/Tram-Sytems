import styles from "./invoice.module.css";

export default function InvoiceNotFound() {
  return (
    <main className={styles.page}>
      <article className={styles.sheet} style={{ textAlign: "center" }}>
        <p className={styles.docTitle}>Invoice</p>
        <h1 className={styles.business}>Invoice not found</h1>
        <p style={{ color: "#4c465c", fontSize: 14 }}>
          This invoice link is invalid or the invoice no longer exists. If you
          received this link from us, please contact us and we will resend it.
        </p>
      </article>
    </main>
  );
}
