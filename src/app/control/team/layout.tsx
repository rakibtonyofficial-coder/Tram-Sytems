import ShellLayout from "../ui/shell-layout";
import TeamViewBar from "../ui/team-view-bar";

// Authenticated section: reads session/workspace on every request.
export const instant = false;

// The section's single view bar (Members / People /
// Departments) renders once here, Notion-style — the sidebar no
// longer carries Team children.
export default function SectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ShellLayout section="Team">
      <TeamViewBar />
      {children}
    </ShellLayout>
  );
}
