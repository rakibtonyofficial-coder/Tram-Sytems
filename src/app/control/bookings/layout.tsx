import ShellLayout from "../ui/shell-layout";
import BookingsViewBar from "../ui/bookings-view-bar";

// Authenticated section: reads session/workspace on every request.
export const instant = false;

// The section's single view bar (Calendar / All bookings /
// Requests / Types / Availability) renders once here,
// Notion-style — the sidebar only carries the one Bookings
// entry.
export default function SectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ShellLayout section="Bookings">
      <BookingsViewBar />
      {children}
    </ShellLayout>
  );
}
