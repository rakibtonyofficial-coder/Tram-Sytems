import styles from "../ui/ui.module.css";
import skeleton from "../ui/skeleton.module.css";

export default function FormsLoading() {
  return (
    <div className={styles.page} role="status" aria-label="Loading forms">
      <div className={styles.header}>
        <div>
          <div className={`${skeleton.bar} ${skeleton.kicker}`} />
          <div className={`${skeleton.bar} ${skeleton.title}`} />
          <div className={`${skeleton.bar} ${skeleton.subtitle}`} />
        </div>
        <div className={`${skeleton.bar} ${skeleton.headerBtn}`} />
      </div>
      <div className={styles.stats}>
        {[0, 1, 2].map((index) => (
          <div key={index} className={styles.stat}>
            <div className={`${skeleton.bar} ${skeleton.cardLineShort}`} />
            <div className={`${skeleton.bar} ${skeleton.cardLine}`} />
          </div>
        ))}
      </div>
      <div className={styles.panel}>
        <div className={`${skeleton.bar} ${skeleton.cardLine}`} />
        <div className={`${skeleton.bar} ${skeleton.cardLine}`} />
        <div className={`${skeleton.bar} ${skeleton.cardLine}`} />
      </div>
    </div>
  );
}
