import styles from "../ui/ui.module.css";
import skel from "../ui/skeleton.module.css";

export default function ProjectsLoading() {
  return (
    <div className={styles.page} role="status" aria-label="Loading projects">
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

      <div className={styles.grid2}>
        {[0, 1, 2, 3].map((i) => (
          <section key={i} className={styles.panel}>
            <div className={`${skel.bar} ${skel.line}`} style={{ width: "55%" }} />
            <div className={`${skel.bar} ${skel.line}`} style={{ width: "85%" }} />
            <div className={`${skel.bar} ${skel.line}`} style={{ width: "40%" }} />
          </section>
        ))}
      </div>
    </div>
  );
}
