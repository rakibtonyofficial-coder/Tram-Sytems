import styles from "../ui/ui.module.css";
import skel from "../ui/skeleton.module.css";

export default function TasksLoading() {
  return (
    <div className={styles.page} role="status" aria-label="Loading tasks">
      <div className={styles.header}>
        <div>
          <div className={`${skel.bar} ${skel.kicker}`} />
          <div className={`${skel.bar} ${skel.title}`} />
          <div className={`${skel.bar} ${skel.subtitle}`} />
        </div>
        <div className={`${skel.bar} ${skel.headerBtn}`} />
      </div>

      <div className={styles.stats}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={styles.stat}>
            <div className={`${skel.bar} ${skel.statLabel}`} />
            <div className={`${skel.bar} ${skel.statValue}`} />
          </div>
        ))}
      </div>

      <section className={styles.panel}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className={styles.listRow}>
            <div className={`${skel.bar} ${skel.cell}`} style={{ width: "38%" }} />
            <div className={`${skel.bar} ${skel.cell}`} style={{ width: "16%" }} />
            <div className={`${skel.bar} ${skel.cell}`} style={{ width: 74 }} />
          </div>
        ))}
      </section>
    </div>
  );
}
