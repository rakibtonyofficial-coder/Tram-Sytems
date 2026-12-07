import styles from "./portal.module.css";

export default function PortalLoading() {
  return (
    <main className={styles.main}>
      <div
        className={styles.skeletonBar}
        style={{ width: "38%", height: 30, marginBottom: 12 }}
      />
      <div
        className={styles.skeletonBar}
        style={{ width: "55%", marginBottom: 28 }}
      />
      <div className={styles.stats}>
        {[0, 1, 2].map((i) => (
          <div key={i} className={styles.stat}>
            <div className={styles.skeletonBar} style={{ width: "50%" }} />
            <div
              className={styles.skeletonBar}
              style={{ width: "35%", height: 28, marginTop: 12 }}
            />
          </div>
        ))}
      </div>
      <div className={styles.panel}>
        <div className={styles.skeletonBar} style={{ width: "30%" }} />
        <div
          className={styles.skeletonBar}
          style={{ width: "100%", marginTop: 16 }}
        />
        <div
          className={styles.skeletonBar}
          style={{ width: "92%", marginTop: 10 }}
        />
        <div
          className={styles.skeletonBar}
          style={{ width: "96%", marginTop: 10 }}
        />
      </div>
    </main>
  );
}
