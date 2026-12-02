"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bookmark, BookOpen, Check, ChevronRight, Eye, List, SlidersHorizontal, Star, User, X } from "lucide-react";
import { periodRankings, type Series, type ShelfData, type ListData } from "@/lib/catalog";
import { usePreferences, useSectionPresentation } from "./preferences";
import { bookKey, bookPath, visibleInDiscovery } from "@/lib/public-data";
import { useLocalAccount } from "@/lib/local-account";
export function SeriesCard({ series, priority = false, label }: {
    series: Series;
    priority?: boolean;
    /** Replaces the rating and view badges, e.g. with a visibility state. */
    label?: string;
}) {
    const { bookmarks, toggleBookmark } = usePreferences();
    const saved = bookmarks.includes(bookKey(series));
    return <article className="series-card">
    <Link href={bookPath(series)} className="card-link">
      <div className="cover">{series.image ? <Image src={series.image} alt={series.title} fill sizes="(max-width: 639px) 29vw, (max-width: 1023px) 23vw, 174px" preload={priority} className="cover-image"/> : <span className="cover-placeholder" aria-hidden="true"><BookOpen size={30}/></span>}
        <div className="cover-gradient"/><div className="card-badges"><span className={`type-badge ${series.type}`}>{series.type}</span>{label ? <span className="status-badge">{label}</span> : <>{series.rating > 0 && <span className="rating-badge"><Star size={12} fill="currentColor"/>{series.rating.toFixed(1)}</span>}<span className="views-badge"><Eye size={12}/>{series.views}</span></>}</div>
      </div>
      <p className="card-title">{series.title}</p>
    </Link>
    <button className={`bookmark-button ${saved ? "saved" : ""}`} aria-label={`${saved ? "Remove bookmark for" : "Bookmark"} ${series.title}`} aria-pressed={saved} onClick={() => toggleBookmark(bookKey(series))}><Bookmark size={16} fill={saved ? "currentColor" : "none"}/></button>
  </article>;
}
export function Shelf({ section, priority = false }: {
    section: ShelfData;
    priority?: boolean;
}) {
    const { discovery } = usePreferences();
    const presentation=useSectionPresentation(section.title,section.medium!=="novel");
    const isNovel = section.medium === "novel";
    const [period, setPeriod] = useState("This week");
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const hasPeriod = !isNovel && ["Trending", "Most Bookmarked"].includes(section.title);
    useEffect(() => {
        function close(event: PointerEvent) { if (!ref.current?.contains(event.target as Node))
            setOpen(false); }
        function key(event: KeyboardEvent) {
            if (event.key === "Escape" && ref.current?.querySelector('[role="menu"]')) {
                setOpen(false);
                ref.current.querySelector<HTMLButtonElement>(".filter-trigger")?.focus();
            }
        }
        document.addEventListener("pointerdown", close);
        document.addEventListener("keydown", key);
        return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", key); };
    }, []);
    useEffect(() => {
        if (open)
            ref.current?.querySelector<HTMLButtonElement>('[role="menu"] button:not(:disabled)')?.focus();
    }, [open]);
    const periodKey = period === "Today" ? "day" : period === "This month" ? "month" : "week";
    const source = section.medium === "novel" ? section.items : periodRankings[section.title]?.[periodKey] ?? section.items;
    const items = source.filter(s => visibleInDiscovery(s,discovery));
    if(presentation.hidden)return null;
    return <section className="shelf" aria-label={section.title} style={presentation.style}>
    <div className="section-heading"><Link href={section.href} className="heading-link"><h2>{section.title}</h2><ChevronRight size={20}/></Link>
      {hasPeriod && <div className="filter" ref={ref}><button className="filter-trigger" aria-label={`${section.title} filters`} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}><SlidersHorizontal size={15}/><span>Period</span>{hasPeriod && <small>· {period}</small>}</button>
        {open && <div className="filter-menu" role="menu" aria-label={`${section.title} filters`} onKeyDown={event => {
                if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key))
                    return;
                event.preventDefault();
                const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
                const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
                const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
                buttons[next]?.focus();
            }}>
          {hasPeriod && <><p className="menu-label">Period</p>{["Today", "This week", "This month"].map(p => <button key={p} role="menuitemradio" aria-checked={period === p} onClick={() => { setPeriod(p); setOpen(false); }}>{p}{period === p && <Check size={15}/>}</button>)}</>}

        </div>}
      </div>}
    </div>
    <div className="shelf-grid">{items.map((s, i) => <SeriesCard key={s.slug} series={s} priority={priority && i < 6}/>)}</div>
    {!items.length && <p className="empty-state">No stories available.</p>}
  </section>;
}
export function GeneralChat() { return null; }
export function SignupBanner() {
    const { user } = useLocalAccount();
    const [hidden, setHidden] = useState(false);
    const presentation=useSectionPresentation("Keep track of everything you read");
    if (user||hidden||presentation.hidden)
        return null;
    return <section className="signup-banner" style={presentation.style} aria-label="Keep track of everything you read"><button className="icon-button banner-close" aria-label="Not now" onClick={() => setHidden(true)}><X size={16}/></button>
    <div className="signup-copy"><h2>Keep track of everything you read</h2><p>A free account saves your bookmarks and progress, and follows you to every device.</p><ul><li><Check size={13}/>Bookmarks and reading lists</li><li><Check size={13}/>Alerts when a bookmark updates</li><li><Check size={13}/><Link href="/signup">Import from Comick</Link> in a few clicks</li></ul><div className="banner-buttons"><Link href="/signup" className="button primary">Create free account</Link><Link href="/login" className="button secondary">Log in</Link></div></div>
    <div className="banner-covers" aria-hidden="true">{["278", "4278", "4163"].map(id => <Image key={id} src={`/assets/series-${id}-cover_400.webp`} alt="" width={78} height={115}/>)}</div>
  </section>;
}
export function ListCard({ item }: {
    item: ListData;
}) {
    return <Link href={item.href} className="list-card"><div className="list-cover-strip">{item.images.map((src, i) => <Image key={i} src={src} alt="" width={130} height={180}/>)}</div><div className="list-card-body"><h3>{item.title}</h3><div className="list-stats"><span><Eye size={13}/>{item.counts[0] || 0}</span><span><Star size={12}/>{item.counts[1] || 0}</span><span><List size={13}/>{item.counts[2] || item.images.length}</span></div><p><User size={13}/>{item.creator}</p></div></Link>;
}
export function ListShelf({ title, items }: {
    title: string;
    items: ListData[];
}) {
    const presentation=useSectionPresentation(title);if(presentation.hidden)return null;
    return <section className="list-shelf" style={presentation.style}><div className="section-heading"><Link href={`/lists?sort=${title === "Popular Lists" ? "popular" : "latest"}`} className="heading-link"><h2>{title}</h2><ChevronRight size={20}/></Link></div><div className="list-grid">{items.map(item => <ListCard key={item.href} item={item}/>)}</div></section>;
}
