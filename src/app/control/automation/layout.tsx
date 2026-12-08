import ShellLayout from "../ui/shell-layout";
import AutomationViewBar from "../ui/automation-view-bar";

// Authenticated section: reads session/workspace on every request.
export const instant = false;

// The section's single view bar (Overview / Workflows /
// Templates / Execution Logs) renders once here, Notion-style.
// The bar hides itself on the workflow builder route, where the
// builder's own header tabs take over.
export default function SectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ShellLayout section="Automation">
      <AutomationViewBar />
      {children}
    </ShellLayout>
  );
}
