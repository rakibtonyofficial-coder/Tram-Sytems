import ShellLayout from "../ui/shell-layout";

// Authenticated section: reads session/workspace on every request.
export const instant = false;

// No section sub-nav strip here: every tasks page renders the
// shared TasksViewBar (Table / Board / Calendar + Team / Fields)
// as its single view bar, Notion-style.
export default function SectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ShellLayout section="Tasks">{children}</ShellLayout>;
}
