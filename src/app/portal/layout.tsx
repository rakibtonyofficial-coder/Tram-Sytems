import type { Metadata } from "next";
import { Fraunces, Inter } from "next/font/google";
import styles from "./portal.module.css";

const fraunces = Fraunces({
  variable: "--font-display",
  subsets: ["latin"],
  axes: ["opsz"],
});

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Client Portal", template: "%s · Client Portal" },
  description: "Your projects, invoices and requests in one place.",
};

/**
 * Portal root layout: fonts + theme frame only. Authentication
 * and access checks live in PortalShell (per page) so the
 * login and invite-join routes stay reachable signed-out.
 */
export default function PortalLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className={`${styles.root} ${fraunces.variable} ${inter.variable}`}>
      {children}
    </div>
  );
}
