import ShellLayout from "../ui/shell-layout";
import DocsFilesViewBar from "../ui/docs-files-view-bar";

// Authenticated section: reads session/workspace on every request.
export const instant = false;

// The section's view bar (Docs / Files) renders once here —
// the sidebar only carries the one "Docs & Files" entry.
export default function SectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ShellLayout section="Docs & Files">
      <DocsFilesViewBar />
      {children}
    </ShellLayout>
  );
}
