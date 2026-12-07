import ShellLayout from "../ui/shell-layout";
import WebsitesSubnav from "../ui/websites-subnav";

// Authenticated section: reads session/workspace on every request.
export const instant = false;

export default function SectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ShellLayout section="Websites">
      <WebsitesSubnav />
      {children}
    </ShellLayout>
  );
}
