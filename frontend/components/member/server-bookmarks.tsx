"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LayoutGrid, List } from "lucide-react";
import { useLocalAccount } from "@/lib/local-account";
import { apiRequest } from "@/shared/api/client";
import { publicWorkToSeries, type PublicWork } from "@/features/catalog/public-catalog-adapter";
import { SeriesCard } from "../shelves";
import { FilterPicker } from "../public/filter-picker";
import { statuses } from "./member-provider";

type Bookmark = {
  work: PublicWork;
  status: string | null;
  rating: number | null;
};

export function ServerBookmarks() {
  const { user, ready } = useLocalAccount();
  if (!ready) return <p role="status">Loading bookmarks…</p>;
  if (!user) return <p><Link href="/login?next=/profile/bookmarks">Log in</Link> to view your bookmarks.</p>;
  return <BookmarkList key={user.id} />;
}

function BookmarkList() {
  const [items, setItems] = useState<Bookmark[] | null>(null);
  const [page, setPage] = useState(1);
  const [next, setNext] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [posters, setPosters] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setItems(null);
    setFailed(false);
    const timer = setTimeout(() => {
      apiRequest<Bookmark[]>("/me/bookmarks", {
        query: { medium: "novel", page, q: query.trim() || undefined, status: statusFilter[0] },
        signal: controller.signal,
      })
      .then(({ data, meta }) => {
        if (controller.signal.aborted) return;
        setItems(data);
        setNext(meta.hasNext === true);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    }, query ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [page, query, statusFilter, retry]);

  return <section className="bookmark-library">
    <div className="member-heading"><h1>Bookmarks</h1></div>
    <div className="bookmark-toolbar">
      <input type="search" aria-label="Search bookmarks" placeholder="Search bookmarks…" value={query}
        onChange={(event) => { setPage(1); setQuery(event.target.value); }} />
      <FilterPicker label="Status" options={statuses.map((status) => ({ label: status, value: status.toLowerCase() }))}
        value={statusFilter} onChange={(values) => { setPage(1); setStatusFilter(values.slice(-1)); }} />
      <button type="button" className="icon-button" aria-label="Poster view" aria-pressed={posters} onClick={() => setPosters(true)}><LayoutGrid size={18} /></button>
      <button type="button" className="icon-button" aria-label="List view" aria-pressed={!posters} onClick={() => setPosters(false)}><List size={18} /></button>
    </div>
    {failed ? <p role="alert">Unable to load bookmarks. <button type="button" onClick={() => setRetry((value) => value + 1)}>Retry</button></p>
      : items === null ? <p role="status">Loading bookmarks…</p>
      : items.length === 0 ? <p className="member-empty">{query || statusFilter.length ? "No bookmarks match these filters." : "No bookmarks yet. Bookmark a novel to start your library."}</p>
      : posters ? <div className="shelf-grid">{items.map(({ work, status, rating }) => <div key={work.id}>
        <SeriesCard series={publicWorkToSeries(work)} />
        {status && <span className="muted"> {status}</span>}{rating !== null && <span> · {rating}/10</span>}
      </div>)}</div>
      : <ul>{items.map(({ work, status, rating }) => <li key={work.id}>
        <Link href={`/novels/${encodeURIComponent(work.slug)}`}>{work.title}</Link>
        {status && <span> · {status}</span>}{rating !== null && <span> · {rating}/10</span>}
      </li>)}</ul>}
    {(page > 1 || next) && <nav aria-label="Bookmark pages">
      <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
      <button type="button" disabled={!next} onClick={() => setPage(page + 1)}>Next</button>
    </nav>}
  </section>;
}
