"use client";

import { useEffect, useState } from "react";
import { ChevronRight, FileText, Pencil, RotateCcw, Save } from "lucide-react";
import { AdminSidebar } from "./admin-sidebar";
import { Dialog } from "@/components/dialog";
import { PolicyContent } from "@/components/policy-content";
import {
  blocksToText,
  policyLabels,
  textToBlocks,
  type PolicyBlock,
  type PolicyKind,
} from "@/lib/policy";
import { apiRequest, ApiError } from "@/shared/api/client";
import type { PolicyDocument } from "@/shared/api/policy-document";

export function AdminPolicyView() {
  const [kind, setKind] = useState<PolicyKind>("rules");
  const [blocks, setBlocks] = useState<PolicyBlock[]>([]);
  const [version, setVersion] = useState<number>(1);
  const [draftText, setDraftText] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [restoring, setRestoring] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load(targetKind: PolicyKind = kind) {
    try {
      const res = await apiRequest<PolicyDocument>(`/admin/policies/${targetKind}`);
      if (res.data?.blocks) {
        setBlocks(res.data.blocks);
        setVersion(res.data.version);
      }
      setLoadError("");
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setLoadError(err.message || "The policy could not be loaded.");
      } else {
        setLoadError("The policy could not be loaded. Please check your connection.");
      }
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => {
    setLoaded(false);
    setNotice("");
    setError("");
    void load(kind);
  }, [kind]);

  async function save() {
    if (draftText === null || busy) return;
    setBusy(true);
    try {
      const newBlocks = textToBlocks(draftText, kind);
      const res = await apiRequest<PolicyDocument>(`/admin/policies/${kind}`, {
        method: "PUT",
        body: {
          expectedVersion: version,
          blocks: newBlocks,
        },
      });
      setBlocks(res.data.blocks);
      setVersion(res.data.version);
      setDraftText(null);
      setError("");
      setNotice("Policy successfully saved and updated.");
    } catch (cause: unknown) {
      if (cause instanceof ApiError && cause.code === "VERSION_409") {
        setError("This policy was changed by another administrator. Reloaded the latest version; review before saving again.");
        await load(kind);
      } else if (cause instanceof ApiError) {
        setError(cause.message || "Could not save the policy.");
      } else {
        setError("Could not save the policy. Please check your connection.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiRequest<PolicyDocument>(`/admin/policies/${kind}/restorations`, {
        method: "POST",
        body: { expectedVersion: version },
      });
      setBlocks(res.data.blocks);
      setVersion(res.data.version);
      setDraftText(null);
      setLoadError("");
      setError("");
      setNotice("Policy restored to original version.");
      setRestoring(false);
    } catch (err: unknown) {
      setRestoring(false);
      if (err instanceof ApiError && err.code === "VERSION_409") {
        setError("This policy was changed by another administrator. Reloaded the latest version.");
        await load(kind);
      } else if (err instanceof ApiError) {
        setError(err.message || "Could not restore the policy.");
      } else {
        setError("Could not restore the policy. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="main member-layout admin-users" id="main-content" lang="en">
      <AdminSidebar />
      <div className="admin-content">
        <div className="admin-breadcrumb">
          <span>Admin</span>
          <ChevronRight size={14} aria-hidden="true" />
          <span>Policy</span>
        </div>
        <header className="admin-heading">
          <div>
            <h1>Policy</h1>
            <p className="muted">Read and edit the site&apos;s rules and privacy policy here.</p>
          </div>
        </header>
        <nav className="admin-management-tabs" aria-label="Policy documents">
          {(["rules", "privacy"] as const).map((value) => (
            <button
              key={value}
              type="button"
              className="button secondary"
              aria-pressed={kind === value}
              disabled={draftText !== null}
              onClick={() => setKind(value)}
            >
              <FileText size={16} aria-hidden="true" />
              <span>{policyLabels[value]}</span>
            </button>
          ))}
        </nav>
        {loadError && (
          <div className="admin-management-error" role="alert">
            {loadError}
            <button className="button secondary" onClick={() => void load()}>
              Reload policy
            </button>
          </div>
        )}
        {!loaded ? (
          <p role="status">Loading policy…</p>
        ) : (
          !loadError && (
            <section
              className="admin-management-panel admin-policy-panel"
              aria-labelledby="policy-editor-heading"
            >
              <header className="admin-management-toolbar">
                <h2 id="policy-editor-heading">{policyLabels[kind]}</h2>
                <div className="admin-management-actions">
                  {draftText === null ? (
                    <>
                      <button
                        type="button"
                        className="button secondary"
                        onClick={() => setRestoring(true)}
                      >
                        <RotateCcw size={16} aria-hidden="true" />
                        <span>Restore original</span>
                      </button>
                      <button
                        type="button"
                        className="button primary"
                        onClick={() => {
                          setDraftText(blocksToText(blocks));
                          setError("");
                          setNotice("");
                        }}
                      >
                        <Pencil size={16} aria-hidden="true" />
                        <span>Edit policy</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="button secondary"
                        onClick={() => {
                          setDraftText(null);
                          setError("");
                        }}
                      >
                        Cancel
                      </button>
                      <button type="button" className="button primary" disabled={busy} onClick={() => void save()}>
                        <Save size={16} aria-hidden="true" />
                        <span>{busy ? "Saving…" : "Save changes"}</span>
                      </button>
                    </>
                  )}
                </div>
              </header>
              {error && (
                <p className="admin-management-error" role="alert">
                  {error}
                </p>
              )}
              <p className="admin-management-notice" role="status">
                {notice}
              </p>
              {draftText === null ? (
                <div className="admin-policy-document">
                  <PolicyContent blocks={blocks} embedded />
                </div>
              ) : (
                <div className="admin-policy-editor">
                  <label htmlFor="policy-editor-text">
                    Markdown content
                    <textarea
                      id="policy-editor-text"
                      className="admin-policy-textarea"
                      rows={22}
                      value={draftText}
                      onChange={(event) => setDraftText(event.target.value)}
                    />
                  </label>
                  <p className="muted">
                    Use # for document title, ## for sections, and ### for subsections. Bullet lists,
                    numbered lists, bold, and italics are supported.
                  </p>
                </div>
              )}
            </section>
          )
        )}
      </div>

      <Dialog
        open={restoring}
        onClose={() => setRestoring(false)}
        title="Restore original policy"
        className="admin-policy-dialog"
      >
        <div lang="en">
          <h2>Restore {policyLabels[kind]}?</h2>
          <p className="admin-confirm-copy">
            Do you want to discard changes and restore the default {policyLabels[kind].toLowerCase()}?
          </p>
          <div className="admin-dialog-actions">
            <button
              type="button"
              className="button secondary"
              onClick={() => setRestoring(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="button admin-danger"
              disabled={busy}
              onClick={() => void restore()}
            >
              {busy ? "Restoring…" : "Restore original"}
            </button>
          </div>
        </div>
      </Dialog>
    </main>
  );
}
