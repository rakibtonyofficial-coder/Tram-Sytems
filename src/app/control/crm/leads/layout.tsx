// Leads sits under the CRM section: the shell (sidebar, topbar,
// breadcrumb section "CRM") comes from src/app/control/crm/layout.tsx,
// exactly as it does for Contacts and Companies, which have no layout
// of their own. This passthrough exists only to document that — adding
// a second ShellLayout here would nest the shell twice.
export default function LeadsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
