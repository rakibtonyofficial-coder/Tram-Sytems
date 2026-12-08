import ShellLayout from "../ui/shell-layout";
import CrmViewBar from "../ui/crm-view-bar";

// Authenticated section: reads session/workspace on every request.
export const instant = false;

// The section's single view bar (Contacts / Companies / Leads /
// Segments / Follow-ups) renders once here, Notion-style — the
// sidebar no longer carries CRM children.
export default function SectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ShellLayout section="CRM">
      <CrmViewBar />
      {children}
    </ShellLayout>
  );
}
