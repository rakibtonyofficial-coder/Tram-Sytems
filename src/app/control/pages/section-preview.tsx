import type { CSSProperties } from "react";
import type { PageSection } from "@/types/control/pages";
import SectionRenderer from "@/app/p/[slug]/sections";
import publicStyles from "@/app/p/[slug]/page.module.css";

/**
 * In-app preview of a page's sections, rendered with the REAL public
 * renderer in its non-interactive preview mode (forms are static
 * mock-ups; nothing can be submitted and no database rows are read
 * or written). Used by the template gallery, the template demo page
 * and the builder's live preview.
 *
 * - variant "full": natural size, for the demo page and builder.
 * - variant "mini": scaled-down thumbnail for gallery cards.
 */
export default function SectionPreview({
  sections,
  siteName,
  accent,
  variant = "full",
}: {
  sections: PageSection[];
  siteName?: string;
  accent?: string;
  variant?: "full" | "mini";
}) {
  const frame = (
    <div
      className={publicStyles.shell}
      style={
        {
          "--accent": accent || "#ef4444",
          minHeight: "auto",
        } as CSSProperties
      }
    >
      {siteName && (
        <header className={publicStyles.siteHeader}>{siteName}</header>
      )}
      <SectionRenderer sections={sections} formsById={{}} preview />
    </div>
  );

  if (variant === "mini") {
    return (
      <div
        aria-hidden="true"
        style={{
          height: 190,
          overflow: "hidden",
          position: "relative",
          borderRadius: 10,
          background: "#faf9fc",
          pointerEvents: "none",
          userSelect: "none",
        }}
      >
        <div
          style={{
            width: "312.5%",
            height: 600,
            transform: "scale(0.32)",
            transformOrigin: "top left",
          }}
        >
          {frame}
        </div>
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(to bottom, rgba(250,249,252,0) 62%, rgba(250,249,252,0.9) 100%)",
          }}
        />
      </div>
    );
  }

  return (
    <div
      style={{
        borderRadius: 12,
        overflow: "hidden",
        background: "#faf9fc",
        pointerEvents: "none",
        userSelect: "none",
      }}
      aria-hidden="true"
    >
      {frame}
    </div>
  );
}
