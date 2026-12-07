import styles from "../ui/ui.module.css";
import skel from "../ui/skeleton.module.css";

export default function AnalyticsLoading() {
  return (
    <div className={styles.page} role="status" aria-label="Loading analytics">
      <div className={styles.header}>
        <div>
          <div className={`${skel.bar} ${skel.kicker}`} />
          <div className={`${skel.bar} ${skel.title}`} />
          <div className={`${skel.bar} ${skel.subtitle}`} />
        </div>
        <div className={`${skel.bar} ${skel.headerBtn}`} />
      </div>

      {[0, 1].map((section) => (
        <div key={section} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className={styles.stats}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={styles.stat}>
                <div className={`${skel.bar} ${skel.statLabel}`} />
                <div className={`${skel.bar} ${skel.statValue}`} />
              </div>
            ))}
          </div>
          <section className={styles.panel}>
            <div className={`${skel.bar} ${skel.line}`} style={{ width: "32%" }} />
            <div className={`${skel.bar} ${skel.line}`} style={{ width: "88%" }} />
            <div className={`${skel.bar} ${skel.line}`} style={{ width: "70%" }} />
          </section>
        </div>
      ))}
    </div>
  );
}
