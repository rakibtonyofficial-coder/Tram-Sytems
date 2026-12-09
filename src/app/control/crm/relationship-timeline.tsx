import Link from "next/link";
import {
  BellRing,
  CalendarDays,
  ClipboardList,
  CreditCard,
  FileText,
  HandCoins,
  Mail,
  MessagesSquare,
  Phone,
  Rocket,
  StickyNote,
  Users,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type {
  TimelineEntry,
  TimelineIcon,
  TimelineResult,
} from "@/lib/control/relationship-timeline";
import styles from "../ui/ui.module.css";

const ICONS: Record<TimelineIcon, LucideIcon> = {
  note: StickyNote,
  call: Phone,
  meeting: CalendarDays,
  email: Mail,
  follow_up: BellRing,
  task: ClipboardList,
  form: FileText,
  deal: HandCoins,
  project: Rocket,
  invoice: FileText,
  payment: CreditCard,
  booking: CalendarDays,
  portal: MessagesSquare,
  automation: Zap,
  created: Users,
};

/**
 * The unified relationship timeline: one feed for everything that
 * happened with a contact or company, newest first. Entries link to
 * the underlying record wherever a route exists.
 */
export default function RelationshipTimeline({
  result,
  emptyText,
}: {
  result: TimelineResult;
  emptyText: string;
}) {
  if (result.entries.length === 0) {
    return <p className={styles.cellMuted}>{emptyText}</p>;
  }
  return (
    <div>
      {result.entries.map((entry) => (
        <TimelineRow key={entry.id} entry={entry} />
      ))}
      {result.capped && (
        <p className={styles.cellMuted} style={{ marginTop: 10 }}>
          Showing the latest {result.entries.length} of {result.total}{" "}
          events.
        </p>
      )}
    </div>
  );
}

function TimelineRow({ entry }: { entry: TimelineEntry }) {
  const Icon = ICONS[entry.icon];
  const body = (
    <>
      <div className={styles.linkRow}>
        <span className={styles.cellStrong}>{entry.text}</span>
        <span className={`${styles.badge} ${styles.badgePurple}`}>
          <Icon size={11} style={{ marginRight: 4 }} />
          {entry.label}
        </span>
      </div>
    </>
  );
  return (
    <div className={styles.listRow} style={{ alignItems: "flex-start" }}>
      <div>
        {entry.href ? (
          <Link href={entry.href} style={{ textDecoration: "none" }}>
            {body}
          </Link>
        ) : (
          body
        )}
      </div>
      <span className={styles.cellMuted}>
        {new Date(entry.at).toLocaleString()}
      </span>
    </div>
  );
}
