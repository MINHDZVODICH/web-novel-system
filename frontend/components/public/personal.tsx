"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { History, X } from "lucide-react";
import { useReadingHistory } from "@/lib/history";
export function ContinueReadingView() {
    const { history, clear } = useReadingHistory();
    const [page, setPage] = useState(0);
    const pageCount = Math.ceil(history.length / 50);
    useEffect(() => { if (page > 0 && page >= pageCount) setPage(Math.max(0, pageCount - 1)); }, [page, pageCount]);
    return <main className="main continue-page" id="main-content">
      <div className="section-heading"><div><h1 className="page-title">Reading history</h1><p className="muted">Chapters opened on this device, newest first.</p></div>{history.length > 0 && <button className="button secondary" onClick={() => { clear(); setPage(0); }}>Clear history</button>}</div>
      {history.length ? <><div className="history-grid">{history.slice(page * 50, (page + 1) * 50).map(item => <article className="history-card" key={item.key + ":" + item.chapter}>
        <Link href={`${item.medium === "novel" ? "/novels" : "/series"}/${item.slug}/${item.chapter}`}><Image src={item.image} alt="" width={80} height={120}/><div><h2>{item.title}</h2><p>{item.chapterTitle}</p><progress value={item.percent} max={100} aria-label={`Chapter ${item.chapter} progress`}/><span>{item.percent === 100 ? "Completed" : `${item.percent}% read`}</span><small>Last read {new Date(item.updated).toLocaleString()}</small></div></Link>
        <Link className="button secondary history-continue" href={`${item.medium === "novel" ? "/novels" : "/series"}/${item.slug}/${item.chapter}`}>Continue reading ch. {item.chapter}</Link>
        <button className="icon-button" aria-label={`Remove ${item.title} chapter ${item.chapter} from history`} onClick={() => clear(item.key, item.chapter)}><X size={16}/></button>
      </article>)}</div>{pageCount > 1 && <nav aria-label="History pages"><button className="button secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><span> Page {page + 1} of {pageCount} </span><button className="button secondary" disabled={page >= pageCount - 1} onClick={() => setPage(page + 1)}>Next</button></nav>}</> : <div className="empty-panel"><History size={32}/><h2>Pick up where you left off</h2><p>Your reading progress appears here when you open a chapter.</p><Link href="/search" className="button primary">Explore series</Link></div>}
    </main>;
}
