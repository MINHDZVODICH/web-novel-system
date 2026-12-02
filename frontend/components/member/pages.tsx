"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  Bell,
  Bookmark,
  BookOpen,
  Check,
  CheckCheck,
  Clock,
  Heart,
  MessageSquare,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { apiRequest } from "@/shared/api/client";
import { useLocalAccount } from "@/lib/local-account";
import { restoreReadingHistory, useReadingHistory, type ReadingHistorySnapshot } from "@/lib/history";
import { Customization } from "./settings";
import { BookmarkImport, MemberLibrary } from "./library";
import { MemberLists, SavedLists } from "./lists";
import { MemberCollections } from "./posts";
import { useMember } from "./member-provider";
import { ServerHistory } from "./server-history";

export function MemberHistory() {
  const { history, clear } = useReadingHistory(); const { user } = useLocalAccount();
  const [query, setQuery] = useState(""), [oldest, setOldest] = useState(false), [undoBuffer, setUndoBuffer] = useState<ReadingHistorySnapshot | null>(null), [feedback, setFeedback] = useState("");
  const clearButton = useRef<HTMLButtonElement>(null), undoButton = useRef<HTMLButtonElement>(null), heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { setUndoBuffer(null); setFeedback(""); }, [user?.id, user?.username]);
  useEffect(() => {
    if (!undoBuffer) return;
    const timer = setTimeout(() => { if (document.activeElement === undoButton.current) heading.current?.focus(); setUndoBuffer(null); setFeedback(""); }, 8000);
    return () => clearTimeout(timer);
  }, [undoBuffer]);
  function clearHistory() { const snapshot = clear(); if (snapshot) { setUndoBuffer(snapshot); setFeedback("Reading history cleared."); } else setFeedback("Could not clear reading history. Existing data was preserved."); }
  function undoHistory() {
    if (!undoBuffer || !restoreReadingHistory(undoBuffer)) { setFeedback("Could not restore reading history. Allow browser storage and try Undo again."); return; }
    setUndoBuffer(null); setFeedback("Reading history restored."); requestAnimationFrame(() => clearButton.current?.focus());
  }
  const items = history.filter(h => h.title.toLowerCase().includes(query.toLowerCase())).sort((a, b) => oldest ? a.updated - b.updated : b.updated - a.updated);
  return <section><div className="member-heading"><h1 ref={heading} tabIndex={-1}>History</h1><button ref={clearButton} className="button secondary" disabled={!history.length} onClick={clearHistory}>Clear history</button></div><p className={undoBuffer ? "history-undo" : undefined} role="status">{feedback}{undoBuffer && <button ref={undoButton} onClick={undoHistory}>Undo</button>}</p><div className="member-row"><input type="search" placeholder="Search your history…" aria-label="Search your history" value={query} onChange={e => setQuery(e.target.value)}/><button className="button secondary" onClick={() => setOldest(!oldest)}>{oldest ? "Oldest" : "Newest"}</button></div>{items.map(h => <article className="member-panel history-item" key={`${h.key}:${h.chapter}`}><Link href={`${h.medium === "novel" ? "/novels" : "/series"}/${h.slug}/${h.chapter}`}><h2>{h.title}</h2><p>Chapter {h.chapter} · {h.percent}% · {new Date(h.updated).toLocaleString()}</p></Link><button className="button secondary" aria-label={`Remove ${h.title} from history`} onClick={() => clear(h.key, h.chapter)}>Remove</button></article>)}{!items.length && <p className="member-empty">No reading history in this view.</p>}</section>;
}
function getNotificationMeta(type: string): { Icon: LucideIcon; categoryClass: string } {
  switch (type) {
    case "New followers":
      return { Icon: UserPlus, categoryClass: "notif-category-follower" };
    case "New chapters":
      return { Icon: BookOpen, categoryClass: "notif-category-chapter" };
    case "Comment replies":
    case "Wall posts":
    case "Mentions":
      return { Icon: MessageSquare, categoryClass: "notif-category-community" };
    case "Likes":
    case "Dislikes":
      return { Icon: Heart, categoryClass: "notif-category-reaction" };
    case "List saves":
      return { Icon: Bookmark, categoryClass: "notif-category-bookmark" };
    default:
      return { Icon: Bell, categoryClass: "notif-category-default" };
  }
}

function formatNotificationDate(created: string): string {
  try {
    const date = new Date(created);
    if (isNaN(date.getTime())) return created;
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    if (diffMs < 0) return date.toLocaleDateString();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 1) return "Just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;

    return date.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
    });
  } catch {
    return created;
  }
}

export function Notifications() {
  const member = useMember();
  const [type, setType] = useState("All types");
  const [feedback, setFeedback] = useState("");
  const names = [
    "All types",
    "Comment replies",
    "Mentions",
    "Likes",
    "Dislikes",
    "New followers",
    "List saves",
    "New chapters",
  ];
  const items = member.data.notifications.filter(
    (n) => type === "All types" || n.type === type,
  );
  const unreadCount = member.data.notifications.filter((n) => !n.read).length;

  return (
    <section className="notifications-section">
      <div className="notifications-header">
        <div className="notifications-title-area">
          <h1>Notifications</h1>
          {unreadCount > 0 && (
            <span className="notifications-unread-pill">{unreadCount} new</span>
          )}
        </div>
        <div className="notifications-top-actions">
          <button
            className="button secondary notifications-action-btn"
            disabled={member.data.notifications.length === 0}
            onClick={() => {
              const hadUnread = unreadCount > 0;
              const saved = member.update((d) => {
                d.notifications.forEach((n) => (n.read = true));
                return d;
              });
              setFeedback(
                !saved
                  ? "Could not update notifications. Allow browser storage and try again."
                  : hadUnread
                    ? "All notifications marked as read."
                    : "All notifications are already read.",
              );
            }}
          >
            <CheckCheck size={16} aria-hidden="true" />
            <span>Mark all read</span>
          </button>
          <button
            className="button secondary notifications-action-btn"
            disabled={member.data.notifications.length === 0}
            onClick={() => {
              if (confirm("Clear all notifications?")) {
                member.update((d) => ({ ...d, notifications: [] }));
              }
            }}
          >
            <Trash2 size={16} aria-hidden="true" />
            <span>Clear all</span>
          </button>
        </div>
      </div>

      {feedback && (
        <p className="notifications-feedback" role="status">
          {feedback}
        </p>
      )}

      <div className="notifications-filter-bar">
        <div className="notifications-select-container">
          <SlidersHorizontal
            size={14}
            className="notifications-filter-icon"
            aria-hidden="true"
          />
          <select
            aria-label="Notification type"
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setFeedback("");
            }}
            className="notifications-select"
          >
            {names.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <span className="notifications-summary-count">
          Showing {items.length} {items.length === 1 ? "notification" : "notifications"}
        </span>
      </div>

      {items.map((n) => {
        const { Icon, categoryClass } = getNotificationMeta(n.type);
        return (
          <article
            className={`member-panel notification-card ${
              n.read ? "is-read" : "unread-notification"
            }`}
            key={n.id}
          >
            <div className={`notification-icon-wrap ${categoryClass}`}>
              <Icon size={18} aria-hidden="true" />
            </div>

            <div className="notification-content">
              <div className="notification-meta">
                <span className="notification-badge">{n.type}</span>
                <span
                  className="notification-time"
                  title={new Date(n.created).toLocaleString()}
                >
                  <Clock size={12} aria-hidden="true" />
                  {formatNotificationDate(n.created)}
                </span>
              </div>
              <Link
                href={
                  n.href === "/profile/overview"
                    ? "/profile/customization"
                    : n.href
                }
                className="notification-link"
              >
                {n.text}
              </Link>
            </div>

            <div className="notification-side">
              {!n.read && (
                <span
                  className="notification-unread-dot"
                  title="Unread"
                  aria-label="Unread"
                />
              )}
              <button
                className={`button secondary notification-toggle-btn ${
                  n.read ? "is-read" : "is-unread"
                }`}
                aria-label={n.read ? "Mark unread" : "Mark as read"}
                title={n.read ? "Mark unread" : "Mark as read"}
                onClick={() => {
                  setFeedback("");
                  member.update((d) => {
                    const target = d.notifications.find((item) => item.id === n.id)!;
                    target.read = !target.read;
                    return d;
                  });
                }}
              >
                {n.read ? (
                  <>
                    <Check size={13} aria-hidden="true" />
                    <span>Read</span>
                  </>
                ) : (
                  <span>Unread</span>
                )}
              </button>
            </div>
          </article>
        );
      })}

      {!items.length && (
        <div className="member-empty notifications-empty-state">
          <Bell
            size={32}
            className="notifications-empty-icon"
            aria-hidden="true"
          />
          <p className="notifications-empty-title">No notifications</p>
          <p className="notifications-empty-subtitle">
            {type === "All types"
              ? "You're all caught up! New chapter releases, follower updates, and comments will show up here."
              : `No notifications in "${type}". Try selecting "All types".`}
          </p>
        </div>
      )}
    </section>
  );
}
export function Devices() {
  const { signOut } = useLocalAccount(), member = useMember();
  return <section><h1>Devices</h1><p className="muted">Local demo sessions; these do not manage sessions on other websites.</p><div className="member-panel"><h2>This browser · Current session</h2><button className="button secondary" onClick={signOut}>Sign out</button></div>{member.data.otherDevices && <div className="member-panel"><h2>Example other device</h2><p>Demo entry</p><button className="button secondary" onClick={() => member.update(d => ({ ...d, otherDevices: false }))}>Sign out device</button></div>}<button className="button secondary" disabled={!member.data.otherDevices} onClick={() => member.update(d => ({ ...d, otherDevices: false }))}>Sign out everywhere else</button></section>;
}
export function Connections() {
  const member = useMember(); const [feedback, setFeedback] = useState("");
  return <section><h1>Connections</h1><p>External tracker connections and library import/export. Profile privacy is in Customization.</p><nav className="member-section-nav" aria-label="Library transfer"><Link href="/profile/bookmarks">Bookmarks &amp; export</Link><Link href="/profile/bookmarks/import">Import bookmarks</Link><Link href="/profile/connections" aria-current="page">Connections</Link></nav><div className="member-panel"><h2>Comick</h2><p>Import followed manga, reading status and last-read chapter.</p><p className="muted">Local simulation: this does not authorize or contact Comick. Use file import for your actual exported library.</p><button className="button secondary" onClick={() => { if (member.update(d => ({ ...d, connection: !d.connection }))) setFeedback(member.data.connection ? "Demo connection removed." : "Demo connection enabled. No remote account was linked."); }}>{member.data.connection ? "Disconnect demo" : "Connect demo"}</button><Link className="button secondary" href="/profile/bookmarks/import">Import a file</Link></div><p role="status">{feedback}</p></section>;
}
export function EarlyAccess() {
  const member = useMember(); const [code, setCode] = useState(""), [feedback, setFeedback] = useState("");
  return <section><h1>Early access</h1><p>Supporters can redeem their Discord access code.</p><p className="muted">Local simulation: use DEMO-ACCESS. No Discord membership is checked.</p><form className="member-form" onSubmit={e => { e.preventDefault(); if (code !== "DEMO-ACCESS") { setFeedback("Invalid demo code."); return; } if (member.update(d => ({ ...d, access: true }))) setFeedback("Demo access activated on this device."); }}><label>Code<input placeholder="ABCD123456" required maxLength={64} value={code} onChange={e => setCode(e.target.value)}/></label><button className="button primary" disabled={member.data.access}>Redeem</button></form><h2>Your access</h2><p>{member.data.access ? "Demo early access active." : "You don't have early access right now."}</p>{member.data.access && <button className="button secondary" onClick={() => member.update(d => ({ ...d, access: false }))}>Remove demo access</button>}<p role="status">{feedback}</p></section>;
}
export function BadgesPage() {
  return <section><h1>Badges</h1><h2>Your showcase</h2><p className="member-empty">No badges earned yet.</p><h2>All badges</h2>{[["Early Adopter", "Join during the early community period."], ["Format Specialist", "Read works across comic and novel formats."], ["Time Read", "Build your reading time."], ["Reading Streak", "Keep reading on consecutive days."], ["Reputation", "Earn votes from other readers."], ["Commenting", "Join discussions."], ["Followers", "Grow your reader community."]].map(([name, description]) => <div className="member-panel" key={name}><h3>{name}</h3><p className="muted">{description}</p><small>Locked</small></div>)}</section>;
}
export function BlockedUsers() {
  const [users, setUsers] = useState<{ id: string; username: string; displayName: string }[]>();
  const [error, setError] = useState("");
  const [unblocking, setUnblocking] = useState<string>();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const blocked: NonNullable<typeof users> = [];
      try {
        for (let page = 1; ; page += 1) {
          const { data, meta } = await apiRequest<typeof blocked>("/me/blocks", {
            query: { page, limit: 100 }, signal: controller.signal,
          });
          blocked.push(...data);
          if (!meta.hasNext) break;
        }
        if (!controller.signal.aborted) setUsers(blocked);
      } catch {
        if (!controller.signal.aborted) setError("Could not load blocked users.");
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  async function unblock(id: string) {
    setUnblocking(id);
    setError("");
    try {
      await apiRequest(`/me/blocks/${encodeURIComponent(id)}`, { method: "DELETE" });
      setUsers(current => current?.filter(user => user.id !== id));
    } catch {
      setError("Could not unblock this user.");
    } finally {
      setUnblocking(undefined);
    }
  }

  return <section><h1>Blocked users</h1>
    {error && <p role="alert">{error}</p>}
    {!users && !error && <p role="status">Loading blocked users…</p>}
    {users?.length === 0 && <p className="member-empty">You haven&apos;t blocked anyone.</p>}
    {users?.map(user => <div className="member-panel" key={user.id}>
      <Link href={`/u/${encodeURIComponent(user.username)}`}>{user.displayName || user.username}</Link>
      <button className="button secondary" disabled={Boolean(unblocking)} onClick={() => void unblock(user.id)}>Unblock</button>
    </div>)}
  </section>;
}
export function MemberPage({ section, id }: { section: string; id?: string }) {
  switch (section) { case "bookmarks": return id === "import" ? <BookmarkImport/> : <MemberLibrary/>; case "lists": return <MemberLists id={id}/>; case "saved-lists": return <SavedLists/>; case "history": return <ServerHistory profile/>; case "customization": return <Customization/>; case "connections": return <Connections/>; case "devices": return <Devices/>; case "early-access": return <EarlyAccess/>; case "badges": return <BadgesPage/>; case "blocked-users": return <BlockedUsers/>; case "comments": return <MemberCollections mode="comments"/>; case "posts": return <MemberCollections mode="posts"/>; case "saved-posts": return <MemberCollections mode="saved"/>; default: return <section><h1>Page not found</h1><Link href="/profile/customization">Customization</Link></section>; }
}
