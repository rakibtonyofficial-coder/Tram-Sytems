import ShellLayout from "../ui/shell-layout";

// Authenticated section: reads session/workspace on every request.
export const instant = false;

export default function SectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ShellLayout section="Sales Pipeline">{children}</ShellLayout>;
}
