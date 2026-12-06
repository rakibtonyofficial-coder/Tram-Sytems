
import { getWorkspaceContext } from "@/lib/control/workspace";

// This layout verifies the session/workspace before rendering, which is
// runtime data. Opt out of instant prerendering (Next.js Cache Components).
export const instant = false;

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await getWorkspaceContext();

  return <>{children}</>;
}
