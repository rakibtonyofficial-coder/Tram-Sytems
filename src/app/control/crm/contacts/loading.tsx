import styles from "../../ui/ui.module.css";
import skel from "../../ui/skeleton.module.css";

export default function ContactsLoading() {
  return (
    <div className={styles.page} role="status" aria-label="Loading contacts">
      <div className={styles.pageHead}>
        <div className={styles.pageHeadMain}>
          <div className={`${skel.bar} ${skel.headerBtn}`} style={{ width: 36, height: 36 }} />
          <div className={`${skel.bar} ${skel.title}`} />
        </div>
        <div className={`${skel.bar} ${skel.headerBtn}`} />
      </div>

      <div className={`${skel.bar} ${skel.subtitle}`} style={{ width: "55%" }} />

      <div className={styles.dbWrap}>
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
