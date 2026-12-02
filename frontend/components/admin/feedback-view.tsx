"use client";

import { useEffect, useState } from "react";
import { ChevronRight, Inbox, MessageSquare, Search } from "lucide-react";
import { AdminSidebar } from "./admin-sidebar";
import { ReviewStatusBadge } from "./review-status";
import {
  feedbackStatuses,
  readAdminFeedback,
  saveAdminFeedbackReview,
  type FeedbackItem,
  type FeedbackStatus,
} from "@/lib/admin-feedback";
import { ApiError } from "@/shared/api/client";

export type AdminFeedbackItem = FeedbackItem;

export function AdminFeedbackView() {
  const [items, setItems] = useState<AdminFeedbackItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [note, setNote] = useState("");
  const selected = items.find((item) => item.id === selectedId);
  const dirty = !!selected && note !== selected.note;
  const filtered = items.filter(
    (item) =>
      (!filter || item.status === filter) &&
      `${item.title} ${item.body} ${item.author}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );

  async function load(preserveNote = false) {
    try {
      const mapped = await readAdminFeedback();
      setItems(mapped);
      const current = mapped.find((item) => item.id === selectedId) || mapped[0];
      setSelectedId(current?.id || "");
      if (!preserveNote) setNote(current?.note || "");
      setLoadError("");
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setLoadError(err.message || "Feedback could not be loaded.");
      } else {
        setLoadError("Feedback could not be loaded. Please check your connection.");
      }
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function open(item: AdminFeedbackItem) {
    if (dirty || busy) return;
    setSelectedId(item.id);
    setNote(item.note);
    setError("");
    setNotice("");
    if (item.status !== "new") return;
    setBusy(true);
    try {
      const updated = await saveAdminFeedbackReview(item.id, {
        status: "in_progress",
        note: item.note,
        expectedVersion: item.version,
      });
      const nextItem: AdminFeedbackItem = {
        ...item,
        status: updated.status,
        note: updated.note,
        version: updated.version,
      };
      setItems((prev) => prev.map((record) => (record.id === item.id ? nextItem : record)));
      setNotice("Feedback marked as In Progress.");
    } catch {
      setError(
        "Could not mark this feedback as In Progress. Its saved status has not changed; click it to try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function finish(status: Extract<FeedbackStatus, "dismissed" | "resolved">) {
    if (!selected || busy) return;
    setBusy(true);
    try {
      const updated = await saveAdminFeedbackReview(selected.id, {
        status,
        note,
        expectedVersion: selected.version,
      });
      const nextItem: AdminFeedbackItem = {
        ...selected,
        status: updated.status,
        note: updated.note,
        version: updated.version,
      };
      setItems((prev) => prev.map((item) => (item.id === selected.id ? nextItem : item)));
      setNote(updated.note);
      setError("");
      setNotice(`Feedback marked as ${feedbackStatuses[updated.status]}.`);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.code === "VERSION_409") {
        setError("This feedback was updated by another administrator. Reloaded latest state.");
        await load(true);
      } else if (err instanceof ApiError) {
        setError(err.message || "Could not save the review.");
      } else {
        setError("Could not save the review. Please check your connection.");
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
          <span>Feedback</span>
        </div>
        <header className="admin-heading">
          <div>
            <h1>Feedback</h1>
            <p className="muted">Review submissions and track their progress without leaving this page.</p>
          </div>
        </header>
        <div className="admin-stats" aria-label="Feedback statistics">
          {[
            { label: "Total feedback", value: items.length },
            {
              label: "Needs attention",
              value: items.filter((item) => item.status === "new" || item.status === "in_progress")
                .length,
            },
            {
              label: "Resolved",
              value: items.filter((item) => item.status === "resolved").length,
            },
          ].map((stat) => (
            <div className="admin-stat" key={stat.label}>
              <div>
                <span className="muted">{stat.label}</span>
                <strong>{stat.value}</strong>
              </div>
              <MessageSquare size={20} aria-hidden="true" />
            </div>
          ))}
        </div>
        {loadError && (
          <div className="admin-management-error" role="alert">
            {loadError}
            <button className="button secondary" onClick={() => void load()}>
              Reload feedback
            </button>
          </div>
        )}
        {!loaded ? (
          <p role="status">Loading feedback…</p>
        ) : (
          !loadError && (
            <>
              <div className="admin-feedback-filters">
                <label>
                  <span>Search feedback</span>
                  <input
                    type="search"
                    disabled={dirty}
                    placeholder="Search title, content, or author…"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </label>
                <label>
                  <span>Filter status</span>
                  <select
                    disabled={dirty}
                    value={filter}
                    onChange={(event) => setFilter(event.target.value)}
                  >
                    <option value="">All statuses</option>
                    {Object.entries(feedbackStatuses).map(([value, label]) => (
                      <option value={value} key={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="admin-feedback-layout">
                <section
                  className="admin-management-panel admin-feedback-inbox"
                  aria-labelledby="feedback-inbox-heading"
                >
                  <div className="admin-management-toolbar">
                    <h2 id="feedback-inbox-heading">Feedback inbox</h2>
                    <span role="status">
                      {filtered.length} {filtered.length === 1 ? "result" : "results"}
                    </span>
                  </div>
                  {filtered.length ? (
                    <ul className="admin-feedback-list">
                      {filtered.map((item) => (
                        <li key={item.id}>
                          <button
                            aria-pressed={selectedId === item.id}
                            disabled={dirty}
                            onClick={() => void open(item)}
                          >
                            <ReviewStatusBadge status={item.status} />
                            <strong>{item.title || "Untitled feedback"}</strong>
                            <span className="muted">
                              @{item.author} · {item.source}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="admin-empty">
                      <Search size={24} aria-hidden="true" />
                      <h3>No feedback found</h3>
                      <p className="muted">Try another search or status filter.</p>
                    </div>
                  )}
                </section>
                {selected ? (
                  <section
                    className="admin-management-panel admin-feedback-detail"
                    aria-labelledby="feedback-detail-title"
                  >
                    <ReviewStatusBadge status={selected.status} />
                    <h2 id="feedback-detail-title">{selected.title || "Untitled feedback"}</h2>
                    <p className="muted">
                      From @{selected.author} · {selected.source}
                    </p>
                    <p className="admin-feedback-body">{selected.body || "No message content."}</p>
                    <div className="admin-feedback-review">
                      <label>
                        Internal note
                        <textarea
                          rows={5}
                          maxLength={4000}
                          value={note}
                          placeholder="Record the investigation, decision, or follow-up…"
                          onChange={(event) => setNote(event.target.value)}
                        />
                      </label>
                      {dirty && (
                        <p className="muted">
                          Dismiss or resolve to save your note before switching feedback or filters.
                        </p>
                      )}
                      {error && (
                        <p className="admin-management-error" role="alert">
                          {error}
                        </p>
                      )}
                      <p className="admin-management-notice" role="status">
                        {notice}
                      </p>
                      <div className="admin-management-actions">
                        <button
                          type="button"
                          className="button secondary"
                          disabled={busy || (selected.status === "dismissed" && !dirty)}
                          onClick={() => void finish("dismissed")}
                        >
                          Dismiss
                        </button>
                        <button
                          type="button"
                          className="button primary"
                          disabled={busy || (selected.status === "resolved" && !dirty)}
                          onClick={() => void finish("resolved")}
                        >
                          Resolve
                        </button>
                      </div>
                    </div>
                  </section>
                ) : (
                  <section className="admin-management-panel admin-empty">
                    <Inbox size={28} aria-hidden="true" />
                    <h2>No feedback yet</h2>
                    <p className="muted">Submissions will appear here.</p>
                  </section>
                )}
              </div>
            </>
          )
        )}
      </div>
    </main>
  );
}
