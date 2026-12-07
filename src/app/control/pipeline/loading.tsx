import styles from "../ui/ui.module.css";
import skel from "../ui/skeleton.module.css";

const COLUMNS = [3, 2, 2, 1, 1];

export default function PipelineLoading() {
  return (
    <div className={styles.page} role="status" aria-label="Loading pipeline">
      <div className={styles.header}>
        <div>
          <div className={`${skel.bar} ${skel.kicker}`} />
          <div className={`${skel.bar} ${skel.title}`} />
          <div className={`${skel.bar} ${skel.subtitle}`} />
        </div>
        <div className={`${skel.bar} ${skel.headerBtn}`} />
      </div>

      <div className={styles.board}>
        {COLUMNS.map((cards, col) => (
          <section key={col} className={styles.column}>
            <div className={styles.columnHead}>
              <div className={`${skel.bar} ${skel.cell}`} style={{ width: "45%" }} />
              <div className={`${skel.bar} ${skel.cell}`} style={{ width: 22 }} />
            </div>
            {Array.from({ length: cards }).map((_, i) => (
              <article key={i} className={styles.card}>
                <div className={`${skel.bar} ${skel.cardLine}`} />
                <div className={`${skel.bar} ${skel.cardLineShort}`} />
              </article>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
