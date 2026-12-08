"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import ui from "../../ui/ui.module.css";
import styles from "./form-builder.module.css";

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard API can be unavailable (permissions, insecure
      // context) — the text stays selectable in the field either way.
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      type="button"
      className={`${ui.btnGhost} ${ui.btnSmall}`}
      onClick={copy}
      aria-label={label}
      style={{ flexShrink: 0 }}
    >
      {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
      &nbsp;{copied ? "Copied" : "Copy"}
    </button>
  );
}

/**
 * "Connect to your website" panel on the form page: the public
 * link, an embed snippet for external websites (the public page
 * renders chrome-less with ?embed=1), and a pointer to the page
 * builder's Form block for forms inside this app's own pages and
 * funnels.
 */
export default function ConnectPanel({
  publicUrl,
  embedCode,
  isActive,
}: {
  publicUrl: string;
  embedCode: string;
  isActive: boolean;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div>
        <span className={ui.label}>Public link</span>
        <div className={styles.copyRow}>
          <input
            className={`${ui.input} ${ui.mono} ${styles.copyField}`}
            readOnly
            value={publicUrl}
            aria-label="Public form link"
            onFocus={(event) => event.target.select()}
          />
          <CopyButton text={publicUrl} label="Copy public form link" />
        </div>
        {!isActive && (
          <p className={ui.cellMuted} style={{ margin: "6px 0 0" }}>
            This form is switched off — the link will not accept submissions
            until it is active.
          </p>
        )}
      </div>

      <div>
        <span className={ui.label}>Embed on any website</span>
        <div className={styles.copyRow}>
          <span className={styles.copyField}>
            <textarea
              className={`${ui.textarea} ${ui.mono}`}
              readOnly
              rows={3}
              value={embedCode}
              aria-label="Embed code"
              onFocus={(event) => event.target.select()}
              style={{ fontSize: 12 }}
            />
          </span>
          <CopyButton text={embedCode} label="Copy embed code" />
        </div>
        <p className={ui.cellMuted} style={{ margin: "6px 0 0" }}>
          Paste this snippet into any website (WordPress, Wix, a custom page…)
          and the form appears there without its page frame — submissions
          still land here.
        </p>
      </div>

      <p className={ui.cellMuted} style={{ margin: 0 }}>
        Building a page or funnel here instead? Open it in the page builder and
        add the <strong>Form</strong> block — it lists this form and renders it
        live on the page.
      </p>
    </div>
  );
}
