import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";

/* Display type: Plus Jakarta Sans — a geometric, highly legible
   sans chosen for the Ireland/global launch so headings stay
   friendly and easy to read for non-technical owners (it replaces
   the Fraunces serif, which read as "editorial" rather than
   "simple software"). UI/body stays on Inter. Both are scoped to
   the control app via the .tram-control wrapper below; the public
   homepage and public pages keep their own fonts. */
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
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
    <div className={`tram-control ${jakarta.variable} ${inter.variable}`}>
      {children}
    </div>
  );
}
