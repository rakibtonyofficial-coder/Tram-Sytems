import { TriangleAlert } from "lucide-react";
import ui from "../ui/ui.module.css";

/**
 * Availability warning badges (Bookings Pro). A booking that
 * lands outside its assignee's hours or on their day off still
 * saves — these amber badges are how the team notices. Renders
 * nothing when there are no warnings.
 */
export default function AvailabilityWarningBadges({
  warnings,
}: {
  warnings: string[];
}) {
  if (warnings.length === 0) return null;
  return (
    <>
      {warnings.map((warning) => (
        <span
          key={warning}
          className={`${ui.badge} ${ui.badgeAmber}`}
          title={warning}
          style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
        >
          <TriangleAlert size={12} aria-hidden /> {warning}
        </span>
      ))}
    </>
  );
}
