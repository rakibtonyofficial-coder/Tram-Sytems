
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Brand You Brain",
  description: "The operating workspace for Brand You Brain.",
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
