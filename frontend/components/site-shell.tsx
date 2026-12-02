"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUp, Bell, Bookmark, ChevronRight, Home, Menu, MessageSquare, Search, SlidersHorizontal, User } from "lucide-react";
import { moreLinks } from "@/lib/catalog";
import { Dialog } from "./dialog";
import { PreferencesProvider, usePreferences } from "./preferences";
import { people } from "@/lib/public-data";
import { useLocalAccount } from "@/lib/local-account";
import { SessionProvider } from "@/shared/auth/session-provider";
import { apiRequest } from "@/shared/api/client";
import { normalizeMediaUrl, type PublicWork } from "@/features/catalog/public-catalog-adapter";
import { ChangePasswordDialog } from "./member/change-password-dialog";
import { AuthorProvider } from "./author/author-store";
import { MemberProvider, useMember } from "./member/member-provider";
import { Avatar } from "./public/common";
import { personNameStyle } from "@/lib/profile-style";
import { ThemeLoader } from "./member/settings";
import { NAV_CHUNKS, isRouteCurrent } from "@/lib/hci-tokens";
import { AccountMenu } from "./member/account-menu";
import { StoryAdvisor } from "./public/story-advisor";
export function Logo() {
    return <Link href="/" className="logo" aria-label="NovelVerse home">Novel<span>Verse</span></Link>;
}
function Header() {
    const { user } = useLocalAccount();
    const [panel, setPanel] = useState<"search" | "menu" | "notifications" | "account" | "password" | null>(null);
    const [statusNotice, setStatusNotice] = useState<string | null>(null);
    const member = useMember();
    const { data } = member;
    const [query, setQuery] = useState("");
    const [navigationQuery, setNavigationQuery] = useState("");
    const [searchTab, setSearchTab] = useState("Series");
    const [seriesSearch, setSeriesSearch] = useState<{ query: string; items?: PublicWork[] }>({ query: "" });
    const { discovery, setDiscovery } = usePreferences();
    const adultContent = discovery.ratings.includes("erotica") || discovery.ratings.includes("pornographic");
    const router = useRouter();
    const pathname = usePathname();
    const previousPath = useRef(pathname);
    useEffect(() => {
        if (previousPath.current !== pathname) {
            setPanel(null);
            previousPath.current = pathname;
        }
    }, [pathname]);
    useEffect(() => {
        function handleKey(event: KeyboardEvent) {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
                event.preventDefault();
                setPanel(p => p === "search" ? null : "search");
            }
        }
        document.addEventListener("keydown", handleKey);
        return () => document.removeEventListener("keydown", handleKey);
    }, []);
    const searchQuery = query.trim();
    useEffect(() => {
        if (panel !== "search" || searchTab !== "Series" || !searchQuery) return;
        const controller = new AbortController();
        setSeriesSearch({ query: "" });
        const timer = setTimeout(() => {
            apiRequest<PublicWork[]>("/works", {
                query: { q: searchQuery, medium: "novel", contentMode: adultContent ? "all" : "safe", limit: 8 },
                signal: controller.signal,
            }).then(({ data }) => {
                if (!controller.signal.aborted) setSeriesSearch({ query: searchQuery, items: data });
            }).catch(() => {
                if (!controller.signal.aborted) setSeriesSearch({ query: searchQuery });
            });
        }, 250);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [searchQuery, panel, searchTab, adultContent]);
    const userResults = query.trim() ? (user ? [member.person, ...people.filter(p => p.username !== member.person.username)] : people).filter(p => p.username.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8) : [];
    function close() { setPanel(null); }
    return <>
    <header className="header">
      <div className="header-inner">
        <div className="brand-group"><Logo /><button className="icon-button desktop-menu" aria-label="Menu" aria-haspopup="dialog" aria-expanded={panel === "menu"} onClick={() => { setNavigationQuery(window.location.search); setPanel("menu"); }}><Menu size={20}/></button></div>
        <button className="search-trigger" onClick={() => setPanel("search")}><Search size={20}/><span>Search</span><kbd>Ctrl K</kbd></button>
        <nav className="header-actions" aria-label="Account and preferences">
          <button className="icon-button mobile-search" aria-label="Search" onClick={() => setPanel("search")}><Search size={21}/></button>
          <button className="icon-button" aria-label="Notifications" onClick={() => router.push("/notifications")}><Bell size={22}/>{user && data.notifications.some(n => !n.read) && <span className="notification-count">{data.notifications.filter(n => !n.read).length}</span>}</button>
          <Link className="icon-button desktop-account" aria-label="Bookmarks" href="/profile/bookmarks"><Bookmark size={22}/></Link>
          {user ? <button className="icon-button account-trigger" aria-label="Account" aria-haspopup="dialog" aria-expanded={panel === "account"} onClick={() => setPanel(panel === "account" ? null : "account")}><Avatar person={member.person} size={30}/></button> : <><Link className="login-link desktop-account" href="/login">Log in</Link><Link className="button primary desktop-account" href="/signup">Sign up</Link></>}
        </nav>
      </div>
      {statusNotice && (
        <div role="status" aria-live="polite" className="form-feedback site-status-notice">
          <span>{statusNotice}</span>
          <button type="button" onClick={() => setStatusNotice(null)} aria-label="Dismiss notice">×</button>
        </div>
      )}
    </header>
    <Dialog open={panel === "search"} onClose={close} title="Search series" className="search-dialog">
      <form action="/search" className="dialog-search-form">
        <Search size={22}/><input name="q" aria-label="Search series" autoComplete="off" placeholder="Search series…" value={query} onChange={e => setQuery(e.target.value)} autoFocus/>
        <button className="key-button" type="button" onClick={close}>Esc</button>
      </form>
      <div className="search-tabs">{["Series", "Users"].map(tab => <button key={tab} className={tab === searchTab ? "selected" : ""} onClick={() => setSearchTab(tab)}>{tab}</button>)}</div>
      <div className="search-results" aria-live="polite">
        {searchTab === "Users" ? (query.trim() ? userResults.length ? userResults.map(p => { const person = p.username === member.person.username ? member.person : p; return <Link className="search-result" href={`/u/${encodeURIComponent(p.username)}`} key={p.username} onClick={close}><Avatar person={person} size={38}/><div><strong style={personNameStyle(person)} data-animated={person.nameStyle === "Animated gradient" || undefined}>{p.username}</strong><span>{p.reputation.toLocaleString()} reputation</span></div></Link>; }) : <p className="empty-search">No users found.</p> : <p className="empty-search">Type to search users.</p>) : !searchQuery ? <p className="empty-search">Type to search series.</p>
          : seriesSearch.query !== searchQuery ? <p className="empty-search">Searching…</p>
          : !seriesSearch.items ? <p className="empty-search">Unable to load results.</p>
          : seriesSearch.items.length ? seriesSearch.items.map(work => <Link key={work.id} href={`/novels/${encodeURIComponent(work.slug)}`} className="search-result" onClick={close}>
            {work.coverUrl ? <Image src={normalizeMediaUrl(work.coverUrl)} alt="" width={40} height={60} /> : <span aria-hidden="true" />}
            <div><strong>{work.title}</strong><span>{work.type} · {work.status}</span></div><ChevronRight size={17}/>
          </Link>) : <p className="empty-search">No series found for “{query}”.</p>}
      </div>
      {query.trim() && <Link className="all-results" href={`/search?q=${encodeURIComponent(query)}`} onClick={close}>View all results <ChevronRight size={16}/></Link>}
    </Dialog>
    <Dialog open={panel === "menu"} onClose={close} title="Navigation" className="menu-dialog">
      <nav className="menu-links" aria-label="Browse"><div className="menu-group">{NAV_CHUNKS.map(group => group.links.map(([name, href, Icon]) => <Link key={name} href={href} onClick={close} aria-current={isRouteCurrent(pathname, navigationQuery, href) ? "page" : undefined}><Icon size={16} aria-hidden="true"/><span>{name}</span></Link>))}</div></nav>
    </Dialog>
    <Dialog open={panel === "account"} onClose={close} title="Account" className="account-dialog"><AccountMenu onClose={close} onOpenPassword={() => setPanel("password")} onStatus={setStatusNotice}/></Dialog>
    <ChangePasswordDialog open={panel === "password"} onClose={close}/>
    <Dialog open={panel === "notifications"} onClose={close} title="Notifications">
      <Bell className="panel-icon" size={30}/><h2>Stay up to date</h2><p className="muted">Log in to get notified when your bookmarks update.</p><Link href="/login" className="button primary" onClick={close}>Log in</Link>
    </Dialog>
  </>;
}
function Footer() {
    const groups = [
      { title: "Discover", links: [["Trending", "/search?sort=trending"], ["Popular", "/search?sort=popular"], ["Top Rated", "/search?sort=top_rated"], ["Most Bookmarked", "/search?sort=most_bookmarked"], ["Complete & Bingeable", "/search?sort=bingeable"], ["Recently added", "/search?sort=added"]] },
      { title: "Explore", links: [["Home", "/"], ["Leaderboard", "/leaderboard"], ["Reading history", "/continue-reading"], ["User Lists", "/lists"], ["Advanced search", "/search"], ["Random", "/search?sort=random"]] },
      { title: "Site", links: moreLinks },
    ];
    return <footer className="footer"><div className="footer-main">
      <div className="footer-brand"><Logo/></div>
      {groups.map(group => <nav key={group.title} aria-label={`Footer ${group.title}`}><h3>{group.title}</h3>{group.links.map(([title, href]) => <Link key={title} href={href}>{title}</Link>)}</nav>)}
    </div>
    <div className="footer-bottom">
      <span>© 2026 NovelVerse</span>
      <button type="button" className="footer-top" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>Back to top<ArrowUp size={14} aria-hidden="true"/></button>
    </div></footer>;
}
function BottomNav() {
    const { user } = useLocalAccount();
    const path = usePathname();
    const items = [["Home", "/", Home], ["Search", "/search", Search], ["Bookmarks", "/profile/bookmarks", Bookmark], ["Profile", user ? "/profile/customization" : "/login", User]] as const;
    return <nav className="bottom-nav" aria-label="Mobile navigation">{items.map(([label, href, Icon]) => <Link key={label} href={href} aria-label={label} aria-current={isRouteCurrent(path, "", label === "Profile" && user && !isRouteCurrent(path, "", "/profile/bookmarks") ? "/profile" : href) ? "page" : undefined}><Icon size={24} aria-hidden="true"/><span className="bottom-nav-label">{label}</span></Link>)}</nav>;
}
function Shell({ children }: {
    children: ReactNode;
}) {
    const pathname = usePathname();
    if (["/login", "/signup", "/login/reset", "/login/reset-confirm"].includes(pathname) || /^\/(series|novels)\/[^/]+\/\d+(?:\.\d+)?$/.test(pathname))
        return children;
    return <><a href="#main-content" className="skip-link">Skip to content</a><Header />{children}<Footer /><BottomNav /><StoryAdvisor /></>;
}
export function SiteShell({ children }: {
    children: ReactNode;
}) {
    return <SessionProvider><AuthorProvider><MemberProvider><ThemeLoader/><PreferencesProvider><Shell>{children}</Shell></PreferencesProvider></MemberProvider></AuthorProvider></SessionProvider>;
}
