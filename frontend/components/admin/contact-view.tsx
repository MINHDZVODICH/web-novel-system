"use client";

import { useEffect, useState } from "react";
import { ChevronRight, Inbox, Mail, Search } from "lucide-react";
import { AdminSidebar } from "./admin-sidebar";
import { ReviewStatusBadge } from "./review-status";
import { contactStatuses, type ContactStatus } from "@/lib/contact";
import { apiRequest, ApiError } from "@/shared/api/client";
import type { components } from "@/shared/api/generated";

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

type ApiContactMessage = components["schemas"]["ContactMessage"];

export type ContactItem = {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  createdAt: string;
  status: ContactStatus;
  note: string;
  version: number;
};

export function AdminContactView() {
  const [items, setItems] = useState<ContactItem[]>([]);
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
      `${item.subject} ${item.message} ${item.name} ${item.email}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );

  async function load(preserveNote = false) {
    try {
      const res = await apiRequest<ApiContactMessage[]>("/admin/contact-messages", {
        query: { limit: 100 },
      });
      const data = res.data || [];
      const mapped: ContactItem[] = data.map((d) => ({
        id: d.id,
        name: d.name,
        email: d.email,
        subject: d.subject,
        message: d.message,
        createdAt: d.createdAt,
        status: d.status,
        note: d.note,
        version: d.version,
      }));
      setItems(mapped);
      const current = mapped.find((item) => item.id === selectedId) || mapped[0];
      setSelectedId(current?.id || "");
      if (!preserveNote) setNote(current?.note || "");
      setLoadError("");
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setLoadError(err.message || "Contact messages could not be loaded.");
      } else {
        setLoadError("Contact messages could not be loaded. Please check your connection.");
      }
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function open(item: ContactItem) {
    if (dirty || busy) return;
    setError("");
    setNotice("");
    let current = item;
    if (item.status === "new") {
      setBusy(true);
      try {
        const res = await apiRequest<ApiContactMessage>(`/admin/contact-messages/${item.id}`, {
          method: "PATCH",
          body: {
            status: "in_progress",
            note: item.note,
            expectedVersion: item.version,
          },
        });
        const updated = res.data;
        const nextItem: ContactItem = {
          ...item,
          status: updated.status,
          note: updated.note,
          version: updated.version,
        };
        setItems((prev) => prev.map((m) => (m.id === item.id ? nextItem : m)));
        current = nextItem;
        setNotice("Contact message marked as In Progress.");
      } catch {
        setError(
          "Could not mark this message as In Progress. Its saved status has not changed; click it to try again.",
        );
      } finally {
        setBusy(false);
      }
    }
    setSelectedId(current.id);
    setNote(current.note);
  }

  async function finish(status: Extract<ContactStatus, "dismissed" | "resolved">) {
    if (!selected || busy) return;
    setBusy(true);
    try {
      const res = await apiRequest<ApiContactMessage>(`/admin/contact-messages/${selected.id}`, {
        method: "PATCH",
        body: {
          status,
          note,
          expectedVersion: selected.version,
        },
      });
      const updated = res.data;
      const nextItem: ContactItem = {
        ...selected,
        status: updated.status,
        note: updated.note,
        version: updated.version,
      };
      setItems((prev) => prev.map((m) => (m.id === selected.id ? nextItem : m)));
      setNote(updated.note);
      setError("");
      setNotice(`Contact message marked as ${contactStatuses[updated.status]}.`);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.code === "VERSION_409") {
        setError("This message was updated by another administrator. Reloaded latest state.");
        await load(true);
      } else if (err instanceof ApiError) {
        setError(err.message || "Could not save the review.");
      } else {
        setError("Could not save the review. Please try again.");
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
          <span>Contact</span>
        </div>
        <header className="admin-heading">
          <div>
            <h1>Contact</h1>
            <p className="muted">Read and handle messages submitted through the Contact form.</p>
          </div>
        </header>
        <div className="admin-stats" aria-label="Contact statistics">
          {[
            { label: "Total messages", value: items.length },
            { label: "New messages", value: items.filter((item) => item.status === "new").length },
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
              <Mail size={20} aria-hidden="true" />
            </div>
          ))}
        </div>
        {loadError && (
          <div className="admin-management-error" role="alert">
            {loadError}
            <button className="button secondary" onClick={() => void load()}>
              Reload messages
            </button>
          </div>
        )}
        {!loaded ? (
          <p role="status">Loading messages…</p>
        ) : (
          !loadError && (
            <>
              <div className="admin-feedback-filters">
                <label>
                  <span>Search messages</span>
                  <input
                    type="search"
                    disabled={dirty}
                    placeholder="Search subject, message, name, or email…"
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
                    {Object.entries(contactStatuses).map(([value, label]) => (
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
                  aria-labelledby="contact-inbox-heading"
                >
                  <div className="admin-management-toolbar">
                    <h2 id="contact-inbox-heading">Contact inbox</h2>
                    <span role="status">
                      {filtered.length} {filtered.length === 1 ? "message" : "messages"}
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
                            <strong>{item.subject || "No subject"}</strong>
                            <span className="muted">{item.name || "Anonymous"}</span>
                            <time className="muted" dateTime={item.createdAt}>
                              {dateFormat.format(new Date(item.createdAt))}
                            </time>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="admin-empty">
                      <Search size={24} aria-hidden="true" />
                      <h3>{items.length ? "No matching messages" : "No messages yet"}</h3>
                      <p className="muted">
                        {items.length
                          ? "Try another search or status filter."
                          : "Messages submitted through the Contact form will appear here."}
                      </p>
                    </div>
                  )}
                </section>
                {selected ? (
                  <section
                    className="admin-management-panel admin-feedback-detail"
                    aria-labelledby="contact-message-title"
                  >
                    <ReviewStatusBadge status={selected.status} />
                    <h2 id="contact-message-title">{selected.subject || "No subject"}</h2>
                    <dl className="admin-contact-metadata">
                      <div>
                        <dt>Sender</dt>
                        <dd>{selected.name || "Anonymous"}</dd>
                      </div>
                      <div>
                        <dt>Email</dt>
                        <dd>{selected.email || "Not provided"}</dd>
                      </div>
                      <div>
                        <dt>Received</dt>
                        <dd>
                          <time dateTime={selected.createdAt}>
                            {dateFormat.format(new Date(selected.createdAt))}
                          </time>
                        </dd>
                      </div>
                    </dl>
                    <p className="admin-feedback-body">{selected.message}</p>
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
                          Dismiss or resolve to save your note before switching messages. New messages
                          will be loaded afterwards.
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
                    <h2>Select a message</h2>
                    <p className="muted">Sender details and the full message will appear here.</p>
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
