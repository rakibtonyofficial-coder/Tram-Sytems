import ShellLayout from "../ui/shell-layout";
import FinanceViewBar from "../ui/finance-view-bar";

// Authenticated section: reads session/workspace on every request.
export const instant = false;

// The Finance section's single view bar renders once here (the
// invoices layout renders the same bar — Invoices is a Finance
// view whose routes live outside finance/).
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
