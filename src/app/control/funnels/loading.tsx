import styles from "../ui/ui.module.css";
import skel from "../ui/skeleton.module.css";

export default function FunnelsLoading() {
  return (
    <div className={styles.page} role="status" aria-label="Loading funnels">
      <div className={styles.header}>
        <div>
          <div className={`${skel.bar} ${skel.kicker}`} />
          <div className={`${skel.bar} ${skel.title}`} />
          <div className={`${skel.bar} ${skel.subtitle}`} />
        </div>
        <div className={`${skel.bar} ${skel.headerBtn}`} />
      </div>

      <section className={styles.panel}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={styles.listRow}>
            <div className={`${skel.bar} ${skel.cell}`} style={{ width: "30%" }} />
            <div className={`${skel.bar} ${skel.cell}`} style={{ width: 84 }} />
            <div className={`${skel.bar} ${skel.cell}`} style={{ width: "10%" }} />
            <div className={`${skel.bar} ${skel.cell}`} style={{ width: "16%" }} />
          </div>
        ))}
      </section>
    </div>
  );
}
