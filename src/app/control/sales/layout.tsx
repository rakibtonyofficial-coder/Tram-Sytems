import ShellLayout from "../ui/shell-layout";
import PipelineViewBar from "../ui/pipeline-view-bar";

// Authenticated section: reads session/workspace on every request.
export const instant = false;

// Sales is the Pipeline section now: its pages (Opportunities,
// Pipelines, Forecasting, Proposals) render under the Pipeline
// shell with the section's single view bar.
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
