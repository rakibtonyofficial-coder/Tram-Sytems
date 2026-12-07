import SoonBadge from "./soon-badge";
import styles from "./ui.module.css";

export type ComingSoonItem = {
  name: string;
  blurb: string;
};

/** The shared roadmap for the Team and Projects overviews. */
export const ROADMAP_ITEMS: ComingSoonItem[] = [
  {
    name: "Custom fields",
    blurb: "Add your own fields to projects, tasks and people.",
  },
  {
    name: "Recurring tasks",
    blurb: "Tasks that recreate themselves on a schedule.",
  },
  {
    name: "Guest collaborators",
    blurb: "Invite clients into single projects without full workspace access.",
  },
  {
    name: "AI task suggestions",
    blurb: "Suggested next tasks, owners and estimates from project activity.",
  },
  {
    name: "Built-in chat",
    blurb: "Message the team without leaving Brand You Brain.",
  },
];

/**
 * Roadmap strip: planned features rendered as labelled,
 * non-interactive rows (aria-disabled, no links, no buttons).
 * Nothing here pretends to work — each item is announced with
 * the SOON badge until the real feature ships.
 */
export default function ComingSoonStrip({
  items = ROADMAP_ITEMS,
}: {
  items?: ComingSoonItem[];
}) {
  return (
    <section className={styles.panel} aria-label="Coming soon">
      <h2 className={styles.panelTitle}>
        Coming soon <SoonBadge />
      </h2>
      <p className={styles.panelHint}>
        On the roadmap — labelled, not faked. These are not live yet.
      </p>
      <div>
        {items.map((item) => (
          <div
            key={item.name}
            className={styles.listRow}
            aria-disabled="true"
            style={{ opacity: 0.75 }}
          >
            <div className={styles.grow}>
              <span className={styles.cellStrong}>{item.name}</span>{" "}
              <span className={styles.cellMuted}>{item.blurb}</span>
            </div>
            <SoonBadge />
          </div>
        ))}
      </div>
    </section>
  );
}
