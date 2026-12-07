import type { Metadata } from "next";
import { Fraunces, Inter } from "next/font/google";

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
  title: { default: "Brand You OS", template: "%s · Brand You OS" },
  description: "Your brand's complete operating system for CRM, sales, projects, websites, automation and finance.",
};

export default function ControlLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className={`tram-control ${fraunces.variable} ${inter.variable}`}>
      {children}
    </div>
  );
}
