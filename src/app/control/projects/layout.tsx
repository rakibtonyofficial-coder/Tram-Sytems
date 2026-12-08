import ShellLayout from "../ui/shell-layout";
import ProjectsViewBar from "../ui/projects-view-bar";

// Authenticated section: reads session/workspace on every request.
export const instant = false;

// The section's single view bar (Projects / Templates /
// Milestones / Time tracking) renders once here, Notion-style —
// the old DeliverySubnav strip is gone.
export default function SectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ShellLayout section="Projects">
      <ProjectsViewBar />
      {children}
    </ShellLayout>
  );
}
