"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Check, Copy, ExternalLink, LoaderCircle, Search } from "lucide-react";
import { setFormActiveInline } from "./actions";
import ListToast from "../pages/list-toast";
import ui from "../ui/ui.module.css";
import w from "../ui/websites-ui.module.css";

export type FormListItem = {
  id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
};

type FormStatus = "all" | "active" | "off";

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function FormsClient({
  initialForms,
  submissionCounts,
}: {
  initialForms: FormListItem[];
  submissionCounts: Record<string, number>;
}) {
  const [forms, setForms] = useState(initialForms);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<FormStatus>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const [pendingId, setPendingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return forms.filter((form) => {
      if (status === "active" && !form.is_active) return false;
      if (status === "off" && form.is_active) return false;
      return !needle || `${form.name} ${form.description ?? ""}`.toLowerCase().includes(needle);
    });
  }, [forms, query, status]);

  function toggle(form: FormListItem) {
    if (pending) return;
    const next = !form.is_active;
    setPendingId(form.id);
    setForms((current) => current.map((entry) => entry.id === form.id ? { ...entry, is_active: next } : entry));
    startTransition(async () => {
      const result = await setFormActiveInline(form.id, next);
      if (!result.ok) {
        setForms((current) => current.map((entry) => entry.id === form.id ? { ...entry, is_active: !next } : entry));
        setNote({ text: result.error, error: true });
      }
      setPendingId(null);
    });
  }

  async function copyLink(id: string) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/f/${id}`);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((current) => current === id ? null : current), 1600);
    } catch {
      setNote({ text: "Could not copy the link. Select and copy it from the form editor.", error: true });
    }
  }

  return (
    <>
      <section className={`${w.card} ${w.filterBar}`} aria-label="Filter forms">
        <div className={w.filterTop}>
          <div>
            <h2 className={w.filterTitle}>Your forms</h2>
            <span className={w.filterCount}>{filtered.length} of {forms.length} forms</span>
          </div>
          <label className={w.searchWrap}>
            <Search size={15} aria-hidden className={w.searchIcon} />
            <input
              className={`${ui.input} ${w.searchInput}`}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search forms…"
              aria-label="Search forms"
            />
          </label>
        </div>
        <div className={w.chipRow} role="group" aria-label="Filter by form status">
          {(["all", "active", "off"] as const).map((entry) => (
            <button
              type="button"
              key={entry}
              className={`${w.chipBtn} ${status === entry ? w.chipBtnActive : ""}`}
              aria-pressed={status === entry}
              onClick={() => setStatus(entry)}
            >
              {entry === "all" ? "All forms" : entry === "active" ? "Active" : "Off"}
            </button>
          ))}
        </div>
      </section>

      {filtered.length === 0 ? (
        <div className={ui.empty}>
          <p className={ui.emptyTitle}>{forms.length ? "No forms match" : "No forms yet"}</p>
          <p className={ui.emptyText}>
            {forms.length ? "Try another search or status filter." : "Create your first form below to start capturing leads."}
          </p>
        </div>
      ) : (
        <div className={`${ui.tableWrap} ${w.elevate}`}>
          <table className={ui.table}>
            <thead>
              <tr><th>Form</th><th>Status</th><th>Submissions</th><th>Created</th><th>Public link</th><th style={{ textAlign: "right" }}>Actions</th></tr>
            </thead>
            <tbody>
              {filtered.map((form) => (
                <tr key={form.id}>
                  <td>
                    <Link href={`/control/forms/${form.id}`}>{form.name}</Link>
                    {form.description && <div className={ui.cellMuted}>{form.description}</div>}
                  </td>
                  <td>
                    <span className={`${ui.badge} ${form.is_active ? ui.badgeGreen : ""}`}>
                      {form.is_active ? "Active" : "Off"}
                    </span>
                  </td>
                  <td>{submissionCounts[form.id] ?? 0}</td>
                  <td className={ui.cellMuted}>{formatDate(form.created_at)}</td>
                  <td>
                    <button type="button" className={w.copyLink} onClick={() => copyLink(form.id)} aria-label={`Copy public link for ${form.name}`}>
                      <span className={ui.mono}>/f/{form.id.slice(0, 8)}…</span>
                      {copiedId === form.id ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                    </button>
                  </td>
                  <td>
                    <div className={ui.linkRow} style={{ justifyContent: "flex-end" }}>
                      <Link href={`/control/forms/${form.id}`} className={`${ui.btnPrimary} ${ui.btnSmall}`}>Edit</Link>
                      <a href={`/f/${form.id}`} target="_blank" rel="noreferrer" className={`${ui.btnGhost} ${ui.btnSmall}`} aria-label={`Preview ${form.name}`}><ExternalLink size={13} /> Preview</a>
                      <button type="button" className={`${ui.btnGhost} ${ui.btnSmall}`} onClick={() => toggle(form)} disabled={pendingId === form.id}>
                        {pendingId === form.id ? <LoaderCircle size={14} className={w.spin} /> : null}
                        {form.is_active ? "Turn off" : "Turn on"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ListToast note={note} onDone={() => setNote(null)} />
    </>
  );
}
