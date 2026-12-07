"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createPageFromTemplateInline } from "./inline-actions";
import type { SiteOption } from "./template-card";
import ui from "../ui/ui.module.css";
import w from "../ui/websites-ui.module.css";

/**
 * The fast "Use template" control: one inline server call creates
 * the draft page, then the client routes straight to the builder
 * (whose loading skeleton paints instantly). The button flips to a
 * spinner the moment it is clicked — no form post, no full-page
 * redirect chain — and an error leaves the user where they are with
 * the button recovered. Used by the template demo bar; the gallery
 * card runs the same flow with its own layout.
 */
export default function UseTemplateControl({
  templateId,
  sites,
  label = "Use this template",
  small = false,
}: {
  templateId: string;
  sites: SiteOption[];
  label?: string;
  small?: boolean;
}) {
  const router = useRouter();
  const [siteId, setSiteId] = useState(sites[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function create() {
    if (pending || !siteId) return;
    setError(null);
    startTransition(async () => {
      const result = await createPageFromTemplateInline(siteId, templateId);
      if (result.ok) {
        router.push(`/control/pages/${result.pageId}`);
      } else {
        setError(result.error);
      }
    });
  }

  if (sites.length === 0) return null;

  const buttonClass = `${ui.btnPrimary} ${small ? ui.btnSmall : ""}`;

  return (
    <div>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
        {sites.length > 1 && (
          <label className={ui.field}>
            <span className={ui.label}>Site</span>
            <select
              className={ui.select}
              value={siteId}
              onChange={(event) => setSiteId(event.target.value)}
              disabled={pending}
            >
              {sites.map((site) => (
                <option key={site.id} value={site.id}>
                  {site.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          type="button"
          className={buttonClass}
          onClick={create}
          disabled={pending}
          aria-disabled={pending}
        >
          {pending ? (
            <>
              <Loader2 size={15} className={w.spin} aria-hidden />
              Creating…
            </>
          ) : (
            label
          )}
        </button>
      </div>
      {error && (
        <p className={w.actionError} style={{ marginTop: 8 }}>
          {error}
        </p>
      )}
    </div>
  );
}
