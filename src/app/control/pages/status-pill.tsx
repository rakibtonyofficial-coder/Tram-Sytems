import w from "../ui/websites-ui.module.css";

export type PageStatus = "live" | "site-draft" | "draft";

/** The one status rule for pages: live needs page AND site published. */
export function pageStatus(
  pagePublished: boolean,
  sitePublished: boolean
): PageStatus {
  if (pagePublished && sitePublished) return "live";
  if (pagePublished) return "site-draft";
  return "draft";
}

const LABELS: Record<PageStatus, string> = {
  live: "Live",
  "site-draft": "Site is draft",
  draft: "Draft",
};

/**
 * GHL-style status pill with a state dot (filled green when live),
 * shared by the websites list, the pages table and the hub's
 * recent-pages table so status reads identically everywhere.
 */
export default function StatusPill({ status }: { status: PageStatus }) {
  const tone =
    status === "live" ? w.pillLive : status === "site-draft" ? w.pillAmber : "";
  return (
    <span className={`${w.pill} ${tone}`}>
      <span className={w.pillDot} aria-hidden />
      {LABELS[status]}
    </span>
  );
}
