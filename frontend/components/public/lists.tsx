"use client";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useLocalAccount } from "@/lib/local-account";
import { useMember } from "../member/member-provider";
import { SaveAction, ReportAction } from "../member/actions";
import { ArrowLeft, BookOpen, Bookmark, Check, Clock3, Eye, Flame, Heart, ListChecks, Search, Share2, ThumbsUp, Trophy } from "lucide-react";
import { bookPath, compact, genres, isLegacyLocalNovelId, library, listOrders, readingLists, type ReadingList } from "@/lib/public-data";
import { useSavedIds } from "@/lib/history";
import { SeriesCard } from "../shelves";
import { asBook, isPublic, useAuthor } from "../author/author-store";
import { useAvailableNovels } from "@/features/catalog/use-available-novels";
import { FilterPicker } from "./filter-picker";
import { Avatar, Comments, PersonName, Tabs } from "./common";
export function PublicListCard({ item }: {
    item: ReadingList;
}) {
    const covers = [...new Set([...item.images, ...item.items.map(book => book.image)])].slice(0, 6);
    return <Link href={item.href} className="list-card public-list-card">
      <div className="list-cover-strip"><div className="list-cover-images">{covers.map(src => <div className="list-cover-slice" key={src}><Image src={src} alt="" width={150} height={210}/></div>)}</div><h3>{item.title}</h3></div>
      <div className="list-card-body"><div className="list-stats"><span><Eye size={15}/>{compact(item.views)}</span><span><ThumbsUp size={15}/>{item.likes}</span><span><BookOpen size={15}/>{item.count}</span></div><span className="list-creator"><Avatar person={item.owner} size={20}/>{item.owner ? <PersonName person={item.owner} linked={false}/> : <span>{item.creator}</span>}</span></div>
    </Link>;
}

export function PublicLists({ initialSort = "Popular", items: source = readingLists, title = "User lists", back }: {
    initialSort?: string;
    items?: ReadingList[];
    title?: string;
    back?: {
        href: string;
        label: string;
    };
}) {
    const [sort, setSort] = useState(initialSort), [query, setQuery] = useState(""), [types, setTypes] = useState<string[]>([]), [selectedGenres, setGenres] = useState<string[]>([]), [formats, setFormats] = useState<string[]>([]), [limit, setLimit] = useState(24);
    let items = source;
    const order = listOrders[sort.toLowerCase()];
    if (order)
        items = [...items].sort((a, b) => (order.includes(a.id) ? order.indexOf(a.id) : 10000) - (order.includes(b.id) ? order.indexOf(b.id) : 10000));
    if (sort === "Top")
        items = [...items].sort((a, b) => b.likes - a.likes);
    const filtered = items.filter(l => l.title.toLowerCase().includes(query.trim().toLowerCase()) && (!selectedGenres.length || selectedGenres.some(g => l.genres.some(x => x.slug === g))) && (!types.length || l.items.some(b => types.includes(b.type)) || l.images.some(image => library.some(b => b.image === image && types.includes(b.type)))) && (!formats.length || l.items.some(b => formats.includes(b.medium)) || l.images.some(image => library.some(b => b.image === image && formats.includes(b.medium)))));
    return <main id="main-content" className="main lists-page">{back && <Link href={back.href} className="back-link"><ArrowLeft size={15}/>{back.label}</Link>}<h1 className="page-title">{title}</h1><Tabs label="Sort lists" value={sort} options={["Hot", "Top", "Popular", "Latest"]} icons={{Hot: <Flame size={16} aria-hidden="true"/>, Top: <Trophy size={16} aria-hidden="true"/>, Popular: <Eye size={16} aria-hidden="true"/>, Latest: <Clock3 size={16} aria-hidden="true"/>}} onChange={s => { setSort(s); setLimit(24); }}/><div className="list-filters"><label className="browse-search"><Search size={17}/><input type="search" aria-label="Search lists" placeholder="Search lists" value={query} onChange={e => setQuery(e.target.value)}/></label><FilterPicker label="Types" options={["manga", "manhwa", "manhua", "novel"].map(t => ({ value: t, label: t }))} value={types} onChange={setTypes}/><FilterPicker label="Formats" options={[{value:"comic",label:"Comics"},{value:"novel",label:"Novels"}]} value={formats} onChange={value => { setFormats(value); setLimit(24); }}/><FilterPicker label="Genres" options={genres.map(g => ({ value: g.slug, label: g.name }))} value={selectedGenres} onChange={setGenres} wide/></div>{filtered.length ? <div className="public-list-grid">{filtered.slice(0, limit).map(item => <PublicListCard key={item.id} item={item}/>)}</div> : <div className="empty-panel"><h2>No lists found</h2><p>Try changing the search or filters.</p></div>}{filtered.length > limit && <div className="load-more"><button className="button secondary" onClick={() => setLimit(limit + 24)}>Load more</button></div>}</main>;
}
export function ListDetailView({ item, editHref }: {
    item: ReadingList;
    editHref?: string;
}) {
    const { user } = useLocalAccount(); const member = useMember();
    const [tab, setTab] = useState("Series"), [guestLiked, setLiked] = useState(false), [shared, setShared] = useState(false);
    const saved = useSavedIds("chikari-saved-lists");
    const liked = user ? member.data.votes["list:"+item.id]===1 : guestLiked;
    const candidates = item.items.length ? item.items : library.filter(book => item.images.includes(book.image));
    const author = useAuthor();
    const novels = useAvailableNovels(tab === "Series"
      ? candidates.filter(book => book.medium === "novel").map(book => book.slug)
      : []);
    const publicSlugs = new Set(novels?.map(book => book.slug));
    const items = novels && [...novels, ...author.data.books.filter(book =>
      isLegacyLocalNovelId(book.id) && !publicSlugs.has(book.id) &&
      (isPublic(book) || Boolean(editHref && user?.id === book.owner)) &&
      candidates.some(candidate => candidate.slug === book.id)).map(asBook)];
    return <main id="main-content" className="main public-list-detail"><Link className="list-owner" href={`/u/${encodeURIComponent(item.creator)}`}><Avatar person={item.owner}/><PersonName person={item.owner} linked={false}/></Link><h1>{item.title}</h1>{editHref && <Link className="button secondary" href={editHref}>Edit list</Link>}{item.description && <p className="list-description">{item.description}</p>}<div className="list-metrics"><span><Eye size={15}/>{compact(item.views)}</span><span><ThumbsUp size={15}/>{item.likes + (liked ? 1 : 0)}</span><span><BookOpen size={15}/>{item.count}</span><span><Bookmark size={15}/>{item.saves + ((user?member.data.saved.includes("list:"+item.id):saved.ids.includes(String(item.id))) ? 1 : 0)}</span><span><Clock3 size={15}/>{item.created ? new Date(item.created).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Bangkok" }) : "At capture"}</span></div><div className="list-genres">{item.genres.map(g => <Link href={`/search?genre=${g.slug}`} key={g.slug}>{g.name} · {g.count}</Link>)}</div><div className="list-detail-actions"><button className={`button secondary ${liked ? "active" : ""}`} aria-pressed={liked} onClick={() => {setLiked(!liked);if(user)member.update(d=>{if(d.votes["list:"+item.id])delete d.votes["list:"+item.id];else d.votes["list:"+item.id]=1;return d;});}}><ThumbsUp size={16}/>Like</button>{user ? <SaveAction target={"list:"+item.id}/> : <button className="button secondary" aria-pressed={saved.ids.includes(String(item.id))} onClick={() => saved.toggle(String(item.id))}>{saved.ids.includes(String(item.id)) ? <Check size={16}/> : <Heart size={16}/>} {saved.ids.includes(String(item.id)) ? "Saved" : "Save"}</button>}<button className="button secondary" onClick={async () => { try {
        await navigator.clipboard.writeText(location.href);
        setShared(true);
    }
    catch {
        setShared(false);
    } }}><Share2 size={16}/>{shared ? "Copied" : "Share"}</button><ReportAction target={"list:"+item.id}/><Link className="button secondary" href={`/u/${encodeURIComponent(item.creator)}/lists`}><ListChecks size={16}/>{item.creator}&apos;s lists</Link></div><Tabs value={tab} options={["Series", "Comments"]} label="List contents" onChange={setTab}/>{tab === "Series" ? (
      items === undefined ? <p role="status">Loading novels…</p>
        : items === null ? <p role="alert">Could not load novels in this list.</p>
        : items.length ? <div className="shelf-grid list-detail-books">
          {items.map(book => <SeriesCard key={bookPath(book)} series={book}/>)}
        </div> : <p className="empty-state">No available novels in this list.</p>
    ) : <Comments items={[]} total={item.comments} scope={"list:"+item.id}/>}</main>;
}
