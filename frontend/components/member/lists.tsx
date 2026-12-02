"use client";
import Link from "next/link";
import { useMemberCatalog } from "./library";
import { useEffect, useState } from "react";
import { publicWorkToBook, searchPublicWorks } from "@/features/catalog/public-catalog-adapter";
import { bookKey, bookPath, readingLists, type Book, type Person, type ReadingList } from "@/lib/public-data";
import { useLocalAccount } from "@/lib/local-account";
import { ListDetailView, PublicListCard } from "../public/lists";
import { useMember, type MemberList } from "./member-provider";

export function localReadingList(item: MemberList, person: Person, catalog: Book[]): ReadingList {
  const books = item.keys.map(key => catalog.find(book => bookKey(book) === key)).filter((book): book is Book => !!book);
  return { id: item.id, slug: "local-" + item.id, href: "/lists/local-" + item.id, title: item.title, description: item.description, creator: person.username, owner: person, images: books.map(book => book.image), views: 0, likes: 0, saves: 0, count: books.length, comments: 0, created: item.created, genres: [], items: books };
}

export function MemberLists({ id }: { id?: string }) {
  const library = useMemberCatalog();
  const member = useMember(); const [title, setTitle] = useState(""), [description, setDescription] = useState(""), [isPublic, setPublic] = useState(true), [query, setQuery] = useState(""), [editing, setEditing] = useState(false), [feedback, setFeedback] = useState("");
  const item = member.data.lists.find(l => String(l.id) === id);
  const search = query.trim();
  const [matches, setMatches] = useState<{ query: string; books: Book[] }>();
  useEffect(() => {
    if (!search || !id) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void searchPublicWorks({ q: search.slice(0, 100), limit: 8, signal: controller.signal })
        .then(({items}) => {
          if (!controller.signal.aborted) setMatches({ query: search, books: items.map(publicWorkToBook) });
        })
        .catch(() => {
          if (!controller.signal.aborted) setMatches({ query: search, books: [] });
        });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [id, search]);
  const results = (matches?.query === search ? matches.books : []).filter(book => !item?.keys.includes(bookKey(book)));
  function create() { if (!title.trim()) return; const next: MemberList = { id: Date.now(), title: title.trim(), description: description.trim(), public: isPublic, keys: [], created: new Date().toISOString() }; if (member.update(d => { d.lists.unshift(next); return d; })) { setTitle(""); setDescription(""); setPublic(true); setFeedback("List created."); } }
  function changeKeys(keys: string[]) { if (item) member.update(d => { d.lists.find(l => l.id === item.id)!.keys = keys; return d; }); }
  if (id && !item) return <section><h1>List not found</h1><Link href="/profile/lists">Back to your lists</Link></section>;
  return <section>{item ? <><Link href="/profile/lists">← Lists</Link><div className="member-heading"><h1>{item.title}</h1><Link href={`/lists/local-${item.id}`} className="button secondary">View list</Link></div><p className="muted">{item.public ? "Public" : "Private"}</p><p>{item.description}</p><button className="button secondary" onClick={() => { setTitle(item.title); setDescription(item.description); setPublic(item.public); setEditing(!editing); }}>Edit list details</button>{editing && <form className="member-form" onSubmit={e => { e.preventDefault(); if (title.trim() && member.update(d => { Object.assign(d.lists.find(l => l.id === item.id)!, { title: title.trim(), description: description.trim(), public: isPublic }); return d; })) setEditing(false); }}><label>Title<input required maxLength={150} value={title} onChange={e => setTitle(e.target.value)}/></label><label>Description<textarea maxLength={2500} value={description} onChange={e => setDescription(e.target.value)}/></label><label><input type="checkbox" checked={isPublic} onChange={e => setPublic(e.target.checked)}/> Public</label><div className="member-row"><button className="button primary">Save list</button><button type="button" className="button secondary" onClick={() => setEditing(false)}>Cancel</button></div></form>}<input className="full-width" aria-label="Search works to add" placeholder="Search for a series or novel to add…" value={query} onChange={e => setQuery(e.target.value)}/><div className="member-choice-list">{results.map(book => <button key={bookKey(book)} onClick={() => { changeKeys([...item.keys, bookKey(book)]); setQuery(""); }}>{book.title}</button>)}</div>{!item.keys.length && <p className="member-empty">This list is empty. Search above to add a series or novel.</p>}{item.keys.map((key, i) => { const book = library.find(b => bookKey(b) === key); return book && <div className="member-list-entry" key={key}><Link href={bookPath(book)}>{book.title}</Link><button className="icon-button" aria-label={`Move ${book.title} up`} disabled={i === 0} onClick={() => { const keys = [...item.keys]; [keys[i - 1], keys[i]] = [keys[i], keys[i - 1]]; changeKeys(keys); }}>↑</button><button className="icon-button" aria-label={`Move ${book.title} down`} disabled={i === item.keys.length - 1} onClick={() => { const keys = [...item.keys]; [keys[i + 1], keys[i]] = [keys[i], keys[i + 1]]; changeKeys(keys); }}>↓</button><button className="button secondary" aria-label={`Remove ${book.title} from list`} onClick={() => changeKeys(item.keys.filter(k => k !== key))}>Remove</button></div>; })}</> : <><h1>Create a new list</h1><form className="member-form member-list-create" onSubmit={e => { e.preventDefault(); create(); }}><label>Visibility<select aria-label="List visibility" value={isPublic ? "Public" : "Private"} onChange={e => setPublic(e.target.value === "Public")}><option>Public</option><option>Private</option></select></label><label>Title<input placeholder="My cool list" required maxLength={150} value={title} onChange={e => setTitle(e.target.value)}/></label><label>Brief description (optional)<textarea placeholder="A brief description of what the list is about" maxLength={2500} value={description} onChange={e => setDescription(e.target.value)}/></label><button className="button primary" disabled={!title.trim()}>Create list</button></form>{!member.data.lists.length && <p className="member-empty">You haven&apos;t created any lists yet. Make your first one above.</p>}{member.data.lists.map(list => <article className="member-panel" key={list.id}><h2>{list.title}</h2><p>{list.public ? "Public" : "Private"} · {list.keys.length} works</p><div className="member-row"><Link href={`/lists/local-${list.id}`} className="button secondary">View</Link><Link href={`/profile/lists/${list.id}`} className="button secondary">Edit</Link><button className="button secondary" aria-label={`Delete list ${list.title}`} onClick={() => { if (confirm(`Delete ${list.title}? This cannot be undone.`)) member.update(d => { d.lists = d.lists.filter(l => l.id !== list.id); return d; }); }}>Delete</button></div></article>)}</>}<p role="status">{feedback}</p></section>;
}
export function LocalListDetail({ id }: { id: string }) {
  const library = useMemberCatalog();
  const member = useMember(), { user } = useLocalAccount();
  const item = member.data.lists.find(l => String(l.id) === id);
  if (!member.ready) return <main className="main">Loading list…</main>;
  if (!item || !item.public && !user) return <main id="main-content" className="main"><h1>List not found</h1><Link href="/lists">Browse public lists</Link></main>;
  return <ListDetailView editHref={user?`/profile/lists/${id}`:undefined} item={localReadingList(item, member.person, library)}/>;
}
export function SavedLists() {
  const { data } = useMember(); const items = readingLists.filter(l => data.saved.includes("list:" + l.id)); const own = data.lists.filter(l=>data.saved.includes("list:"+l.id));
  return <section><h1>Saved lists</h1>{items.length+own.length ? <><div className="public-list-grid">{items.map(item => <PublicListCard item={item} key={item.id}/>)}</div>{own.map(l=><article className="member-panel" key={l.id}><Link href={"/lists/local-"+l.id}><h2>{l.title}</h2></Link><p>{l.keys.length} works</p></article>)}</> : <p className="member-empty">You haven&apos;t saved any lists yet. Save a list from its page to find it here.</p>}</section>;
}
