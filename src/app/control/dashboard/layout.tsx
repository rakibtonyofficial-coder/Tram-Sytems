
import { getWorkspaceContext } from "@/lib/control/workspace";

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await getWorkspaceContext();

  return <>{children}</>;
}
