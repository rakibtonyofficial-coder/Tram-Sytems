// Segments sits inside the CRM section: src/app/control/crm/layout.tsx
// already wraps every CRM route in ShellLayout (section "CRM"), the
// same way the sibling Contacts and Companies pages are covered.
// Rendering another ShellLayout here would nest the full app shell
// (sidebar + topbar) inside itself, so this layout is a pass-through
// that keeps the section file structure without double-wrapping.
export const instant = false;

export default function SectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
