import styles from "../ui/ui.module.css";
import skel from "../ui/skeleton.module.css";

export default function WebsitesLoading() {
  return (
    <div className={styles.page} role="status" aria-label="Loading websites">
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

      <section className={styles.panel} style={{ marginTop: 18 }}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={styles.listRow}>
            <div className={`${skel.bar} ${skel.cell}`} style={{ width: "30%" }} />
            <div className={`${skel.bar} ${skel.cell}`} style={{ width: "14%" }} />
            <div className={`${skel.bar} ${skel.cell}`} style={{ width: 74 }} />
          </div>
        ))}
      </section>

      <div className={styles.grid3} style={{ marginTop: 18 }}>
        {[0, 1, 2].map((i) => (
          <div key={i} className={styles.card}>
            <div className={`${skel.bar} ${skel.cardLine}`} />
            <div className={`${skel.bar} ${skel.cardLineShort}`} />
            <div className={`${skel.bar} ${skel.cardLine}`} />
          </div>
        ))}
      </div>
    </div>
  );
}
