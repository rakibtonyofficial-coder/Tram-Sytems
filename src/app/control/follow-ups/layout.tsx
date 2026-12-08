import ShellLayout from "../ui/shell-layout";
import CrmViewBar from "../ui/crm-view-bar";

// Authenticated section: reads session/workspace on every request.
export const instant = false;

// Follow-ups lives inside the CRM section now (it was a Sales
// child), so it renders under the CRM shell with the same
// section view bar as the CRM routes.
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
