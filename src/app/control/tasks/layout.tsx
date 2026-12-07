import ShellLayout from "../ui/shell-layout";
import DeliverySubnav from "../ui/delivery-subnav";

// Authenticated section: reads session/workspace on every request.
export const instant = false;

export default function SectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ShellLayout section="Tasks">
      <DeliverySubnav section="tasks" />
      {children}
    </ShellLayout>
  );
}
