import ShellLayout from "../ui/shell-layout";
import PipelineViewBar from "../ui/pipeline-view-bar";

// Authenticated section: reads session/workspace on every request.
export const instant = false;

// The Pipeline section's single view bar renders once here (the
// sales and products layouts render the same bar — the
// section's pages live in those three folders).
export default function SectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ShellLayout section="Pipeline">
      <PipelineViewBar />
      {children}
    </ShellLayout>
  );
}
