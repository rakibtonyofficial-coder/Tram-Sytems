import ShellLayout from "../ui/shell-layout";
import PipelineViewBar from "../ui/pipeline-view-bar";

// Authenticated section: reads session/workspace on every request.
export const instant = false;

// Products & Services is a Pipeline view now, so it renders
// under the Pipeline shell with the section's single view bar.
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
