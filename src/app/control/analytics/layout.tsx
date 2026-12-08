import ShellLayout from "../ui/shell-layout";
import AnalyticsViewBar from "../ui/analytics-view-bar";

// Authenticated section: reads session/workspace on every request.
export const instant = false;

// The section's single view bar (Overview / Custom Reports /
// Scheduled Reports) renders once here, Notion-style — the
// sidebar no longer carries Analytics children.
export default function SectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ShellLayout section="Analytics">
      <AnalyticsViewBar />
      {children}
    </ShellLayout>
  );
}
