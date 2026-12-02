"use client";
import Link from "next/link";
import { Bookmark } from "lucide-react";
import { useAvailableNovels } from "@/features/catalog/use-available-novels";
import { usePreferences } from "./preferences";
import { SeriesCard } from "./shelves";
export function BookmarksView() {
    const { bookmarks } = usePreferences();
    const items = useAvailableNovels(bookmarks.filter(key => key.startsWith("novel:")).map(key => key.slice(6)));
    return <main className="main bookmarks-page" id="main-content"><h1 className="page-title">Bookmarks</h1>{items && <p className="result-count">{items.length} bookmarked novels · Saved on this device</p>}
    {items === undefined ? <p role="status">Loading bookmarks…</p> : items === null ? <p role="alert">Could not load bookmarks.</p> : items.length ? <div className="shelf-grid">{items.map(s => <SeriesCard key={s.slug} series={s}/>)}</div> : <div className="empty-panel"><Bookmark size={32}/><h2>Your next great read starts here</h2><p>Bookmark a series to keep it in your reading list.</p><Link href="/search" className="button primary">Explore series</Link></div>}
  </main>;
}
