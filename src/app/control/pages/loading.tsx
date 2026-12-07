import styles from "../ui/ui.module.css";
import skel from "../ui/skeleton.module.css";

export default function PagesLoading() {
  return (
    <div className={styles.page} role="status" aria-label="Loading pages">
      <div className={styles.header}>
        <div>
          <div className={`${skel.bar} ${skel.kicker}`} />
          <div className={`${skel.bar} ${skel.title}`} />
          <div className={`${skel.bar} ${skel.subtitle}`} />
        </div>
        <div className={`${skel.bar} ${skel.headerBtn}`} />
      </div>

      <section className={styles.panel}>
        {[0, 1, 2].map((i) => (
          <div key={i} className={styles.listRow}>
            <div className={`${skel.bar} ${skel.cell}`} style={{ width: "26%" }} />
            <div className={`${skel.bar} ${skel.cell}`} style={{ width: "18%" }} />
            <div className={`${skel.bar} ${skel.cell}`} style={{ width: 84 }} />
          </div>
        ))}
      </section>

      <section className={styles.panel}>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className={styles.listRow}>
            <div className={`${skel.bar} ${skel.cell}`} style={{ width: "34%" }} />
            <div className={`${skel.bar} ${skel.cell}`} style={{ width: "14%" }} />
            <div className={`${skel.bar} ${skel.cell}`} style={{ width: "10%" }} />
            <div className={`${skel.bar} ${skel.cell}`} style={{ width: 64 }} />
          </div>
        ))}
      </section>
    </div>
  );
}
