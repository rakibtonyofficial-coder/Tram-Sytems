import styles from "../../ui/ui.module.css";
import skel from "../../ui/skeleton.module.css";

export default function LeadsLoading() {
  return (
    <div className={styles.page} role="status" aria-label="Loading leads">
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

      <div className={styles.tableWrap}>
        <div className={skel.rows}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className={skel.row}>
              <div className={`${skel.bar} ${skel.cell}`} style={{ width: "24%" }} />
              <div className={`${skel.bar} ${skel.cell}`} style={{ width: "16%" }} />
              <div className={`${skel.bar} ${skel.cell}`} style={{ width: "14%" }} />
              <div className={`${skel.bar} ${skel.cell} ${skel.cellGrow}`} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
