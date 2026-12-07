import styles from "../../ui/ui.module.css";
import skel from "../../ui/skeleton.module.css";

export default function PageBuilderLoading() {
  return (
    <div className={styles.page} role="status" aria-label="Loading page builder">
      <div className={styles.header}>
        <div>
          <div className={`${skel.bar} ${skel.kicker}`} />
          <div className={`${skel.bar} ${skel.title}`} />
          <div className={`${skel.bar} ${skel.subtitle}`} />
        </div>
        <div className={`${skel.bar} ${skel.headerBtn}`} />
      </div>

      <section className={styles.panel}>
        <div className={skel.bar} style={{ height: 34, width: "100%" }} />
      </section>

      <div className={styles.grid3}>
        {[0, 1, 2].map((i) => (
          <div key={i} className={styles.card}>
            {[0, 1, 2, 3].map((j) => (
              <div
                key={j}
                className={`${skel.bar} ${skel.cardLine}`}
                style={j === 0 ? undefined : { marginTop: 10 }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
