"use client";
import Link from "next/link";
import { useState } from "react";
import { bookPath, bookReference, details, library } from "@/lib/public-data";
import { useLocalAccount } from "@/lib/local-account";
import { Comments, RichText } from "../public/common";
import { ReviewCard } from "../public/review-card";
import { Attachment, Composer, ReportAction } from "./actions";
import { asComment, useMember, type MemberPost } from "./member-provider";

export const localPostHref = (p: MemberPost) => p.kind === "review" ? `${p.scope}/reviews/local-${p.id}` : p.kind === "post" ? "/profile/posts" : `${p.scope.startsWith("list:") ? "/lists/" + p.scope.slice(5) : p.scope.startsWith("wall:") ? "/u/DemoReader" : p.scope.startsWith("/") ? p.scope : "/profile/comments"}#comment-${p.id}`;
export function PostControls({ post }: { post: MemberPost }) {
  const member = useMember(); const [editing, setEditing] = useState(false);
  return <div><div className="member-row"><button className="text-button" onClick={() => setEditing(!editing)}>{editing ? "Cancel editing" : "Edit"}</button><button className="text-button" onClick={() => { if (confirm("Delete this content?")) member.update(d => ({ ...d, posts: d.posts.filter(p => p.id !== post.id) })); }}>Delete</button>{post.edited && <small className="muted">Edited</small>}</div>{editing && <Composer scope={post.scope} kind={post.kind} initial={post} titleRequired={post.kind === "post"} onDone={() => setEditing(false)}/>}</div>;
}
export function LocalPostRoute({ id, expectedScope }: { id: string; expectedScope?: string }) {
  const member = useMember(), { user } = useLocalAccount();
  const post = member.data.posts.find(p => String(p.id) === id && p.kind === "review" && (!expectedScope || p.scope === expectedScope));
  if (!member.ready) return <main className="main">Loading…</main>;
  if (!post) return <main id="main-content" className="main"><h1>Review not found</h1><Link href="/">Home</Link></main>;
  const href = localPostHref(post);
  return <main id="main-content" className="post-page"><Link href={post.scope + "?tab=reviews"} className="back-link">← {library.find(b => bookPath(b) === post.scope)?.title || "Reviews"}</Link><ReviewCard review={asComment(post, member.person)} href={href} detail/>{user && <PostControls post={post}/>}<ReportAction target={href}/><Comments items={[]} bookStyle scope={href}/></main>;
}
export function MemberProfileActivity({ own, profile }: { own: boolean; profile?: import("./member-provider").LocalProfile }) {
  const member = useMember();
  const data = profile?.data || member.data;
  const tabs = [data.visibility["Enable wall"] || own ? "Wall" : "", data.visibility["Show posts"] || own ? "Posts" : "", data.visibility["Show comments"] || own ? "Comments" : ""].filter(Boolean);
  const [selected, setSelected] = useState("Wall"); const tab = tabs.includes(selected) ? selected : tabs[0];
  if (!tabs.length) return null;
  const posts = data.posts.filter(p => tab === "Comments" ? p.kind === "comment" && !p.scope.startsWith("wall:") : p.kind === "review");
  return <section><div className="member-row">{tabs.map(t => <button key={t} className="button secondary" aria-pressed={tab === t} onClick={() => setSelected(t)}>{t}</button>)}</div>{tab === "Wall" ? <Comments items={[]} title="Wall" scope={"wall:" + (profile?.id || "demo-reader")}/> : <>{posts.map(p => <article className="member-panel" key={p.id}><Link href={localPostHref(p)}><h2>{p.title || p.body.slice(0, 80)}</h2></Link><RichText fallback={p.body}/></article>)}{!posts.length && <p className="member-empty">No {tab?.toLowerCase()} yet.</p>}</>}</section>;
}
export function MemberCollections({ mode }: { mode: "comments" | "posts" | "saved" }) {
  const member = useMember(); const [tab, setTab] = useState("All"), [sort, setSort] = useState("Newest"), [query, setQuery] = useState("");
  const collections = [["posts", "My posts", "/profile/posts"], ["comments", "My comments", "/profile/comments"], ["saved", "Saved", "/profile/saved-posts"]];
  const description = mode === "comments" ? "Comments and replies on chapters, books, and walls" : mode === "saved" ? "Reviews you bookmarked for later" : "Reviews you published";
  const names = mode === "comments" ? ["All", "Comments", "Replies"] : ["All", "Reviews"];
  let posts = member.data.posts.filter(p => mode === "comments" ? p.kind === "comment" : mode === "saved" ? p.kind === "review" && member.data.saved.includes(localPostHref(p)) : p.kind === "review");
  posts = posts.filter(p => (!query || (p.body + p.title).toLowerCase().includes(query.toLowerCase())) && (tab === "All" || tab === "Comments" && !p.parentId || tab === "Replies" && !!p.parentId || tab === "Reviews" && p.kind === "review" || tab === "Posts" && p.kind === "post"));
  posts.sort((a, b) => sort === "Oldest" ? a.id - b.id : sort === "Top" || sort === "Best" ? (member.data.votes[localPostHref(b)] || 0) - (member.data.votes[localPostHref(a)] || 0) : sort === "Worst" ? (member.data.votes[localPostHref(a)] || 0) - (member.data.votes[localPostHref(b)] || 0) : b.id - a.id);
  const capturedReviews = mode === "saved" && tab !== "Posts" ? member.data.saved.flatMap(href=>{const match=href.match(/^\/(novels|series)\/([^/]+)\/reviews\/(\d+)$/);if(!match)return [];const medium=match[1]==="novels"?"novel":"comic";const review=details[medium+":"+match[2]]?.reviews.find(r=>r.id===Number(match[3]))||bookReference.reviews.find(r=>r.id===Number(match[3]));return review?[{review,href}]:[];}) : [];
  return <section><h1>{mode === "comments" ? "My comments" : mode === "saved" ? "Saved" : "My posts"}</h1><p className="muted">{description}</p><nav className="member-section-nav" aria-label="Content collections">{collections.map(([value, label, href]) => <Link href={href} key={value} aria-current={mode === value ? "page" : undefined}>{label}</Link>)}</nav><div className="member-row">{names.map(n => <button className="button secondary" key={n} aria-pressed={tab === n} onClick={() => setTab(n)}>{n}</button>)}<select aria-label="Sort your content" value={sort} onChange={e => setSort(e.target.value)}>{["Newest", "Oldest", "Top", "Worst"].map(n => <option key={n}>{n}</option>)}</select></div><input aria-label="Search your content" type="search" placeholder="Search your content…" value={query} onChange={e => setQuery(e.target.value)}/>{posts.map(post => <article className="member-panel" key={post.id}><Link href={localPostHref(post)}><h2>{post.title || post.body.slice(0, 80)}</h2></Link><p>{new Date(post.created).toLocaleString()} · {post.kind}</p><RichText fallback={post.body}/><Attachment src={post.attachment}/>{mode !== "saved" && <PostControls post={post}/>}</article>)}{capturedReviews.map(({review,href})=><ReviewCard key={href} review={review} href={href}/>)}{!posts.length && !capturedReviews.length && <p className="member-empty">No {mode === "saved" ? "saved posts or reviews" : mode} in this view.</p>}</section>;
}
