import styles from "../../ui/ui.module.css";
import skel from "../../ui/skeleton.module.css";

export default function TemplatesLoading() {
  return (
    <div className={styles.page} role="status" aria-label="Loading templates">
      <div className={styles.header}>
        <div>
          <div className={`${skel.bar} ${skel.kicker}`} />
          <div className={`${skel.bar} ${skel.title}`} />
          <div className={`${skel.bar} ${skel.subtitle}`} />
        </div>
        <div className={`${skel.bar} ${skel.headerBtn}`} />
      </div>

      <div className={styles.grid3}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className={styles.card}>
            <div className={skel.bar} style={{ height: 120, width: "100%" }} />
            <div
              className={`${skel.bar} ${skel.cardLine}`}
              style={{ marginTop: 12 }}
            />
            <div className={`${skel.bar} ${skel.cardLineShort}`} />
          </div>
        ))}
      </div>
    </div>
  );
}
