import styles from "../../ui/ui.module.css";
import skel from "../../ui/skeleton.module.css";

export default function ContactsLoading() {
  return (
    <div className={styles.page} role="status" aria-label="Loading contacts">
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
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className={skel.row}>
              <div className={`${skel.bar} ${skel.cell}`} style={{ width: "22%" }} />
              <div className={`${skel.bar} ${skel.cell}`} style={{ width: "26%" }} />
              <div className={`${skel.bar} ${skel.cell}`} style={{ width: "18%" }} />
              <div className={`${skel.bar} ${skel.cell} ${skel.cellGrow}`} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
