"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { BookOpen, History, X } from "lucide-react";
import { useLocalAccount } from "@/lib/local-account";
import { ApiError, apiRequest } from "@/shared/api/client";
import { normalizeMediaUrl } from "@/features/catalog/public-catalog-adapter";

type Record = { workId: string; chapterId: string; number: number; chapterTitle?: string; percent: number; updatedAt: string };
type Work = { slug: string; title: string; coverUrl: string | null };
type Item = Record & { work: Work | null };
const pageSize = 50;

export function ServerHistory({ guest, profile = false }: { guest?: React.ReactNode; profile?: boolean }) {
  const { user, ready } = useLocalAccount();
  if (!ready) return <p role="status">Loading reading history…</p>;
  if (!user) return guest ?? <p><Link href="/login">Log in</Link> to view reading history.</p>;
  return <HistoryList key={user.id} profile={profile} />;
}

function HistoryList({ profile }: { profile: boolean }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [removed, setRemoved] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [oldest, setOldest] = useState(false);
  const [cleared, setCleared] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setItems(null);
    async function load() {
      const { data } = await apiRequest<{ items: Record[]; total: number }>("/me/history", {
        query: { page, limit: pageSize, q: query.trim() || undefined, order: oldest ? "oldest" : "newest" }, signal: controller.signal,
      });
      const resolved = await Promise.all(data.items.map(async (item): Promise<Item> => {
        try {
          const { data: work } = await apiRequest<Work>(`/works/${item.workId}`, { signal: controller.signal });
          return { ...item, work };
        } catch (error) {
          if (error instanceof ApiError && error.status === 404) return { ...item, work: null };
          throw error;
        }
      }));
      if (controller.signal.aborted) return;
      setItems(resolved);
      setTotal(data.total);
      if (page > 1 && resolved.length === 0) setPage(page - 1);
    }
    void load().catch(() => { if (!controller.signal.aborted) setError("Unable to load reading history."); });
    return () => controller.abort();
  }, [page, refresh, query, oldest]);

  async function change(action: "remove" | "restore" | "clear", item?: Item) {
    if (busy) return;
    setBusy(true);
    setError("");
    setCleared(false);
    try {
      if (action === "restore" && removed) {
        await apiRequest("/me/history-restorations", { method: "POST", skipAuthRefresh: true, body: { chapterIds: [removed] } });
        setRemoved(null);
      } else if (action === "remove" && item) {
        await apiRequest(`/me/history/${item.workId}/chapters/${item.chapterId}`, { method: "DELETE", skipAuthRefresh: true });
        setRemoved(item.chapterId);
      } else if (action === "clear") {
        await apiRequest("/me/history", { method: "DELETE", skipAuthRefresh: true });
        setRemoved(null);
        setPage(1);
        setCleared(true);
      }
      setRefresh((value) => value + 1);
    } catch {
      setError("Unable to update reading history. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const clear = <button type="button" className="button secondary" disabled={busy || (!total && !query.trim())} onClick={() => void change("clear")}>Clear history</button>;
  const content = <>
    {profile ? <>
      <div className="member-heading"><h1>History</h1>{clear}</div>
      <div className="member-row">
        <input type="search" maxLength={100} placeholder="Search your history…" aria-label="Search your history" value={query}
          onChange={(event) => { setError(""); setPage(1); setQuery(event.target.value); }} />
        <button type="button" className="button secondary" onClick={() => { setError(""); setPage(1); setOldest(!oldest); }}>{oldest ? "Oldest" : "Newest"}</button>
      </div>
    </> : <div className="section-heading"><div><h1 className="page-title">Reading history</h1><p className="muted">Recently opened chapters, newest first.</p></div>
      {total > 0 && clear}
    </div>}
    {cleared && <p role="status">Reading history cleared.</p>}
    {removed && <div className="history-undo"><span role="status">Entry removed.</span> <button type="button" disabled={busy} onClick={() => void change("restore")}>Undo removal</button></div>}
    {error && <p role="alert">{error} <button type="button" onClick={() => { setError(""); setRefresh((value) => value + 1); }}>Retry loading</button></p>}
    {!error && items === null && <p role="status">Loading reading history…</p>}
    {items?.length === 0 && (profile ? <p className="member-empty">No reading history in this view.</p> :
      <div className="empty-panel"><History size={32} /><h2>Pick up where you left off</h2><p>Your reading progress appears here when you open a chapter.</p><Link href="/search" className="button primary">Explore novels</Link></div>)}
    {!!items?.length && <div className={profile ? undefined : "history-grid"}>{items.map((item) => {
      const href = item.work && `/novels/${encodeURIComponent(item.work.slug)}/${item.number}`;
      const lastRead = new Date(item.updatedAt).toLocaleString();
      const removeLabel = `Remove ${item.work?.title ?? "unavailable novel"} chapter ${item.number} from history`;
      if (profile) return <article className="member-panel history-item" key={item.workId}>
        {href && item.work ? <Link href={href}>
          <h2>{item.work.title}</h2><p>Chapter {item.number} · {item.percent}% · {lastRead}</p>
        </Link> : <h2>Novel unavailable</h2>}
        <button type="button" className="button secondary" aria-label={removeLabel} disabled={busy} onClick={() => void change("remove", item)}>Remove</button>
      </article>;
      const cover = normalizeMediaUrl(item.work?.coverUrl);
      return <article className="history-card" key={item.workId}>
        {href && item.work ? <>
          <Link href={href}>{cover ? <Image src={cover} alt="" width={80} height={120} /> : <BookOpen aria-hidden="true" />}
            <div><h2>{item.work.title}</h2><p>{item.chapterTitle || `Chapter ${item.number}`}</p>
              <progress value={item.percent} max={100} aria-label={`Chapter ${item.number} progress`} />
              <span>{item.percent === 100 ? "Completed" : `${item.percent}% read`}</span>
              <small>Last read {lastRead}</small>
            </div>
          </Link>
          <Link className="button secondary history-continue" href={href}>Continue reading ch. {item.number}</Link>
        </> : <h2>Novel unavailable</h2>}
        <button type="button" className="icon-button" aria-label={removeLabel} disabled={busy} onClick={() => void change("remove", item)}><X size={16} /></button>
      </article>;
    })}</div>}
    {(page > 1 || page * pageSize < total) && <nav aria-label="History pages">
      <button type="button" className="button secondary" disabled={busy || page === 1} onClick={() => setPage(page - 1)}>Previous</button>
      <span> Page {page} of {Math.ceil(total / pageSize)} </span>
      <button type="button" className="button secondary" disabled={busy || page * pageSize >= total} onClick={() => setPage(page + 1)}>Next</button>
    </nav>}
  </>;
  return profile ? <section>{content}</section> :
    <main className="main continue-page" id="main-content" aria-label="Reading history">{content}</main>;
}
