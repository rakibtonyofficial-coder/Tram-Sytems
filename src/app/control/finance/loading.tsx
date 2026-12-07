import styles from "../ui/ui.module.css";
import skel from "../ui/skeleton.module.css";

export default function FinanceLoading() {
  return (
    <div className={styles.page} role="status" aria-label="Loading finance">
      <div className={styles.header}>
        <div>
          <div className={`${skel.bar} ${skel.kicker}`} />
          <div className={`${skel.bar} ${skel.title}`} />
          <div className={`${skel.bar} ${skel.subtitle}`} />
        </div>
        <div className={`${skel.bar} ${skel.headerBtn}`} />
      </div>

      <div className={styles.stats}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className={styles.stat}>
            <div className={`${skel.bar} ${skel.statLabel}`} />
            <div className={`${skel.bar} ${skel.statValue}`} />
          </div>
        ))}
      </div>

      <section className={styles.panel}>
        <div className={`${skel.bar} ${skel.line}`} style={{ width: "30%" }} />
        <div className={`${skel.bar} ${skel.line}`} style={{ width: "92%" }} />
        <div className={`${skel.bar} ${skel.line}`} style={{ width: "78%" }} />
        <div className={`${skel.bar} ${skel.line}`} style={{ width: "64%" }} />
      </section>

      <div className={styles.grid2}>
        {[0, 1].map((i) => (
          <section key={i} className={styles.panel}>
            <div className={`${skel.bar} ${skel.line}`} style={{ width: "45%" }} />
            <div className={`${skel.bar} ${skel.line}`} style={{ width: "80%" }} />
            <div className={`${skel.bar} ${skel.line}`} style={{ width: "60%" }} />
          </section>
        ))}
      </div>
    </div>
  );
}
