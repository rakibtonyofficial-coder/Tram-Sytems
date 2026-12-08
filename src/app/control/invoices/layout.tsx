import ShellLayout from "../ui/shell-layout";
import FinanceViewBar from "../ui/finance-view-bar";

// Authenticated section: reads session/workspace on every request.
export const instant = false;

// Invoices is a Finance view now, so it renders under the
// Finance shell with the section's single view bar.
export default function SectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ShellLayout section="Finance">
      <FinanceViewBar />
      {children}
    </ShellLayout>
  );
}
