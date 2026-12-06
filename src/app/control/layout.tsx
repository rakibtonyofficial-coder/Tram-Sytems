
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Tram Control — Tram Systems",
  description: "The operating workspace for Tram Systems.",
};

export default function ControlLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="tram-control">
      {children}
    </div>
  );
}
