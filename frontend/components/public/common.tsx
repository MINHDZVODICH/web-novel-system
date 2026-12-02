"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocalAccount } from "@/lib/local-account";
import { useMember, asComment } from "../member/member-provider";
import { MemberVote, SaveAction, Composer, Attachment } from "../member/actions";
import { useState, type ReactNode } from "react";
import { BookOpen, Flag, Hash, MessageSquare, MoreVertical, Reply, RotateCw, ShieldCheck, Star, UserRound, Users } from "lucide-react";
import { compact, localHref, type Comment, type Person, type RichNode } from "@/lib/public-data";
import { normalizeMediaUrl } from "@/features/catalog/public-catalog-adapter";
import { personNameStyle } from "@/lib/profile-style";
import { Dialog } from "../dialog";
import { DiscussionSort } from "./discussion-sort";
export function Avatar({ person, size = 36, onError }: {
    person: Person | null;
    size?: number;
    onError?: () => void;
}) {
    const src = normalizeMediaUrl(person?.avatar);
    const polygon = ["Hexagon", "Diamond", "Flower"].includes(person?.shape || "");
    if (polygon) return <span className="person-avatar avatar-polygon" data-shape={person?.shape} data-ring={person?.ring || undefined} style={{ width: size, height: size }}><span className="avatar-polygon-content">{src ? <Image src={src} alt="" width={size} height={size} onError={onError}/> : <UserRound size={size * .5}/>}</span></span>;
    return src ? <Image className="person-avatar" data-shape={person?.shape} data-ring={person?.ring || undefined} src={src} alt="" width={size} height={size} onError={onError}/> : <span className="person-avatar avatar-placeholder" data-shape={person?.shape} data-ring={person?.ring || undefined} style={{ width: size, height: size }}><UserRound size={size * .5}/></span>;
}
export function PersonName({ person, linked = true }: {
    person: Person | null;
    linked?: boolean;
}) {
    const name = <span className="person-name" data-animated={person?.nameStyle === "Animated gradient" || undefined} style={personNameStyle(person)}>{person?.username || "Reader"}</span>;
    return linked && person ? <Link href={`/u/${encodeURIComponent(person.username)}`}>{name}</Link> : name;
}
export function Badges({ person, labels = false }: {
    person: Person | null;
    labels?: boolean;
}) {
    return <span className="person-badges">{person?.badges.slice(0, 5).map((badge, i) => <span key={badge.label} className={`person-badge badge-color-${i % 4}`} data-icon={badge.icon} title={badge.label}>{badge.icon === "Staryu" ? <svg width={14} height={14} viewBox="0 0 512 512" fill="currentColor" aria-hidden="true"><path d="m246.313 24.563-66.125 133.78L222.25 216c9.095-7.82 17.132-17.24 24.063-28.5V24.562zm18.687.625v162.406c6.37 11.466 14.176 21.062 23.375 29L331 158.25 265 25.187zM164.187 168.094 20.845 188.97l156.53 51.093c10.752-3.268 20.687-7.577 29.782-13.094l-42.97-58.876zm182.782 0L303.593 227.5c9.343 5.507 19.765 9.777 31.28 12.97l157.876-51.19-145.78-21.186zm-91.533 33.844c-17.96 25.962-42.385 42.9-71.25 52.218 22.825 23.285 29.075 53.562 26.782 85.656 30.114-12.898 60.604-9.374 89.874 1.438-2.023-31.53 4.755-61.705 27.156-86.656-30.68-9.16-55.663-26.35-72.563-52.656zM13.25 206.155l106.72 104 68.936-22.344c-5.1-11.618-13.2-22.024-25.22-31.125l-3.374-2.53-147.062-48zm482.156 1.906L349.186 255.5l-.967.844c-11.146 9.762-18.935 20.302-24.095 31.625l67.375 21.967 103.906-101.875zm-301.062 97.625-68.72 22.282-25.718 146.75 28.813-39.47 66.31-90.813c1.518-13.88 1.532-26.83-.686-38.75zm123.906 0c-2.725 12.42-3.01 25.66-1.594 39.72l93.563 128.25-24.658-146.032-67.312-21.938zm-71.938 41.22c-12.81.772-25.57 4.355-38.468 11.656l-64.03 87.718-26.908 36.845 129.406-67.813v-68.406zm18.688.75v67.717l129.625 68.595-91.25-125.095c-13.052-5.493-25.79-9.5-38.375-11.22z"/></svg> : badge.icon === "BookOpen" ? <BookOpen size={14} aria-hidden="true"/> : i % 2 ? <Star size={13}/> : <ShieldCheck size={13}/>}{labels && badge.label}</span>)}</span>;
}
export function RichText({ doc, fallback = "" }: {
    doc?: RichNode | null;
    fallback?: string;
}) {
    function render(node: RichNode, key: number): ReactNode {
        const children = node.content?.map((c, i) => render(c, i));
        if (node.type === "text") {
            let text: ReactNode = node.text || "";
            for (const mark of node.marks || []) {
                if (mark.type === "bold")
                    text = <strong>{text}</strong>;
                if (mark.type === "italic")
                    text = <em>{text}</em>;
                if (mark.type === "code")
                    text = <code>{text}</code>;
                if (mark.type === "strike")
                    text = <s>{text}</s>;
                if (mark.type === "link" && mark.attrs?.href)
                    text = <Link href={localHref(mark.attrs.href)}>{text}</Link>;
                if (mark.type === "spoiler")
                    text = <span className="spoiler" tabIndex={0}>{text}</span>;
            }
            return <span key={key}>{text}</span>;
        }
        if (node.type === "mention")
            return <Link key={key} className="mention" href={`/u/${encodeURIComponent(String(node.attrs?.label || ""))}`}>@{String(node.attrs?.label || "reader")}</Link>;
        if (node.type === "image")
            return typeof node.attrs?.src === "string" && node.attrs.src.startsWith("/assets/") ? <Image key={key} className="discussion-image" src={node.attrs.src} alt={String(node.attrs.alt || "Attached image")} width={500} height={350}/> : null;
        if (node.type === "hardBreak")
            return <br key={key}/>;
        if (node.type === "heading")
            return <h3 key={key}>{children}</h3>;
        if (node.type === "blockquote")
            return <blockquote key={key}>{children}</blockquote>;
        if (node.type === "bulletList")
            return <ul key={key}>{children}</ul>;
        if (node.type === "orderedList")
            return <ol key={key}>{children}</ol>;
        if (node.type === "listItem")
            return <li key={key}>{children}</li>;
        if (node.type === "paragraph")
            return <p key={key}>{children || <br />}</p>;
        return <span key={key}>{children}</span>;
    }
    function inline(text: string) { return text.split(/(\*\*[^*]+\*\*|_[^_]+_|`[^`]+`|\|\|[^|]+\|\|)/g).map((part,i)=>part.startsWith("**")&&part.endsWith("**")?<strong key={i}>{part.slice(2,-2)}</strong>:part.startsWith("_")&&part.endsWith("_")?<em key={i}>{part.slice(1,-1)}</em>:part.startsWith("`")&&part.endsWith("`")?<code key={i}>{part.slice(1,-1)}</code>:part.startsWith("||")&&part.endsWith("||")?<span key={i} className="spoiler" tabIndex={0}>{part.slice(2,-2)}</span>:<span key={i}>{part}</span>); }
    return <div className="rich-text">{doc ? render(doc, 0) : fallback.split(/\n\n+/).map((p, i) => <p key={i}>{inline(p)}</p>)}</div>;
}
export function LoginAction({ children, label = "Log in to continue", className = "button secondary", ariaLabel }: {
    children: ReactNode;
    label?: string;
    className?: string;
    ariaLabel?: string;
}) {
    const [open, setOpen] = useState(false);
    return <><button className={className} aria-label={ariaLabel || (className.includes("icon-button") ? label : undefined)} onClick={() => setOpen(true)}>{children}</button><Dialog open={open} onClose={() => setOpen(false)} title={label} className={label === "Log in to vote" ? "vote-login-dialog" : ""}><h2>{label}</h2><p className="muted">Sign in to follow readers, vote, and comment on stories.</p><div className="login-action-buttons"><Link href="/login" className="button primary" onClick={() => setOpen(false)}>Log in</Link> <Link href="/signup" className="button secondary" onClick={() => setOpen(false)}>Sign up</Link></div></Dialog></>;
}
export function VoteActions({ score, comments, href, likeIcons = true, showSave = true, target: suppliedTarget }: {
    score: number;
    comments?: number;
    href?: string;
    likeIcons?: boolean;
    showSave?: boolean;
    target?: string;
}) {
    const path = usePathname();
    const target = suppliedTarget || href || path;
    return <div className="vote-actions"><MemberVote target={target} score={score} likeIcons={likeIcons}/>{comments != null && href && <Link className="vote-pill" href={href}><MessageSquare size={15}/>{comments}</Link>}{showSave && <SaveAction target={target}/>}</div>;
}
function CommentMenu({ commentId, scope }: { commentId: number; scope: string }) {
    const { user } = useLocalAccount(); const member = useMember(); const [reportReason,setReportReason]=useState("Spam"); const [sent,setSent]=useState(false);
    const [copyLabel, setCopyLabel] = useState("Copy link here");
    const [loginTitle, setLoginTitle] = useState("");
    const menuId = `comment-actions-${commentId}`;
    const anchor = `--comment-actions-${commentId}`;
    return <>
      <button className="icon-button comment-more-button" popoverTarget={menuId} onClick={() => setCopyLabel("Copy link here")} aria-haspopup="menu" aria-label={`More actions for comment ${commentId}`} style={{anchorName: anchor}}><MoreVertical size={16}/></button>
      <div id={menuId} className="comment-action-menu" popover="auto" role="menu" aria-label="Comment actions" style={{positionAnchor: anchor}} onKeyDown={event => {
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button"));
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
        buttons[next]?.focus();
      }}>
        <button role="menuitem" autoFocus onClick={event => { event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover(); setLoginTitle("Log in to report this comment"); }}><Flag size={16}/>Report</button>
        <button role="menuitem" onClick={async () => { try { await navigator.clipboard.writeText(location.href.split("#")[0] + `#comment-${commentId}`); setCopyLabel("Copied"); } catch { setCopyLabel("Copy failed"); } }}><Hash size={16}/><span aria-live="polite">{copyLabel}</span></button>
        <button role="menuitem" onClick={event => { event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover(); setLoginTitle("Log in to see who voted"); }}><Users size={16}/>See who voted</button>
      </div>
      <Dialog open={!!loginTitle} onClose={() => setLoginTitle("")} title={user ? loginTitle.includes("report") ? "Report comment" : "Votes" : loginTitle}><h2>{user ? loginTitle.includes("report") ? "Report comment" : "Votes" : loginTitle}</h2>{!user ? <><p className="muted">Sign in to use this action.</p><Link href="/login" className="button primary" onClick={() => setLoginTitle("")}>Log in</Link></> : loginTitle.includes("report") ? sent ? <p role="status">Report saved to the local moderation queue.</p> : <form className="member-form" onSubmit={e=>{e.preventDefault();if(member.update(d=>{d.reports.push({target:scope+":comment:"+commentId,reason:reportReason,created:new Date().toISOString()});return d;}))setSent(true);}}><label>Reason<select value={reportReason} onChange={e=>setReportReason(e.target.value)}>{["Spam","Harassment","Spoilers","Other"].map(r=><option key={r}>{r}</option>)}</select></label><button className="button primary">Submit report</button></form> : <p>{member.data.votes[scope+":comment:"+commentId] ? `${user.username}: ${member.data.votes[scope+":comment:"+commentId]===1?"Like":"Dislike"}` : "No local votes yet."}</p>}</Dialog>
    </>;
}
export function Comments({ items, total, title = "Comments", bookStyle = false, scope: givenScope }: {
    items: Comment[];
    total?: number;
    title?: string;
    bookStyle?: boolean;
    scope?: string;
}) {
    const path = usePathname(); const scope = givenScope || path;
    const { user } = useLocalAccount(); const member = useMember();
    const [replying,setReplying]=useState<number|null>(null),[editing,setEditing]=useState<number|null>(null);
    const localPosts = member.data.posts.filter(p=>p.scope===scope && p.kind==="comment");
    const [sort, setSort] = useState("New");
    const commentsById = new Map<number, Comment>();
    function collect(comments: Comment[], parentId?: number) {
        for (const comment of comments) {
            if (commentsById.has(comment.id)) continue;
            commentsById.set(comment.id, { ...comment, parentId: comment.parentId ?? parentId });
            collect(comment.replies || [], comment.id);
        }
    }
    collect([...items.filter(c=>!user || !member.data.blocked.includes(c.author?.username || "")), ...localPosts.map(p=>asComment(p,member.person))]);
    const children = new Map<number, Comment[]>();
    const roots: Comment[] = [];
    for (const comment of commentsById.values()) {
        if (comment.parentId != null && commentsById.has(comment.parentId)) {
            const siblings = children.get(comment.parentId) || [];
            siblings.push(comment);
            children.set(comment.parentId, siblings);
        } else roots.push(comment);
    }
    const ordered = (comments: Comment[]) => [...comments].sort((a, b) => sort === "Top" ? b.score - a.score : sort === "Worst" ? a.score - b.score : sort === "Old" ? Date.parse(a.created) - Date.parse(b.created) : Date.parse(b.created) - Date.parse(a.created));
    function renderComment(c: Comment): ReactNode {
        const replies = children.get(c.id) || [];
        const own = user ? localPosts.find(p=>p.id===c.id) : undefined;
        return <div className="comment-thread" data-comment-id={c.id} data-parent-id={c.parentId ?? undefined} key={c.id}>
          <article id={`comment-${c.id}`} className="comment-item">
            <Link href={`/u/${encodeURIComponent(c.author?.username || "reader")}`}><Avatar person={c.author}/></Link>
            <div className="comment-content"><div className="comment-meta"><PersonName person={c.author}/>{!bookStyle && <><Badges person={c.author}/><span>{compact(c.author?.reputation || 0)}</span></>}<small className="comment-time">{c.age || "at capture"}</small></div>
            {editing === c.id && own ? <Composer scope={scope} initial={own} onDone={()=>setEditing(null)}/> : <><RichText doc={c.doc} fallback={c.body}/><Attachment src={own?.attachment}/></>}
            {!c.unavailable && <div className="comment-footer"><MemberVote target={scope+":comment:"+c.id} score={c.score}/>{user ? <button className="text-button" onClick={()=>setReplying(replying===c.id?null:c.id)}><Reply size={14}/>Reply</button> : <Link href="/login">{bookStyle && <Reply size={14}/>}Reply</Link>}<CommentMenu commentId={c.id} scope={scope}/>{own && <><button className="text-button" onClick={()=>setEditing(editing===c.id?null:c.id)}>Edit</button><button className="text-button" onClick={()=>{if(confirm("Delete this comment?"))member.update(d=>{d.posts=d.posts.filter(p=>p.id!==c.id);return d;});}}>Delete</button></>}</div>}</div>
          </article>
          {replying===c.id && <div className="comment-replies"><Composer scope={scope} parentId={c.id} onDone={()=>setReplying(null)}/></div>}
          {replies.length > 0 && <div className="comment-replies" role="group" aria-label={`Replies to ${c.author?.username || "reader"}`}>{ordered(replies).map(renderComment)}</div>}
        </div>;
    }
    const sortSelect = <DiscussionSort label="Sort comments" value={sort} onChange={setSort}/>;
    return <section className="comments-section">
      <div className="section-heading"><h2>{bookStyle && <MessageSquare size={20} aria-hidden="true"/>}{title}{((total ?? items.length)+localPosts.length) > 0 && <span className="comment-count"> ({(total ?? items.length)+localPosts.length})</span>}</h2>{!bookStyle && sortSelect}</div>
      <Composer scope={scope}/>
      {bookStyle && items.length > 0 && <div className="comment-tools">{sortSelect}<button className="icon-button" aria-label="Refresh comments" onClick={() => setSort("New")}><RotateCw size={16}/></button></div>}
      {!items.length && !localPosts.length && <p className="empty-state">{total ? "The comments are not included in this preview." : bookStyle ? "No comments yet. Be the first." : "No comments yet. Start the conversation."}</p>}
      <div className="comment-threads">{ordered(roots).map(renderComment)}</div>
    </section>;
}
export function Tabs({ value, options, onChange, label, disabled = [], icons }: {
    value: string;
    options: string[];
    onChange: (v: string) => void;
    label: string;
    disabled?: string[];
    icons?: Record<string, ReactNode>;
}) {
    return <div className="segmented-tabs" role="tablist" aria-label={label} onKeyDown={event=>{
        if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;
        event.preventDefault();
        const enabled=options.filter(option=>!disabled.includes(option));
        const index=Math.max(0,enabled.indexOf(value));
        const next=event.key==="Home"?0:event.key==="End"?enabled.length-1:(index+(event.key==="ArrowRight"?1:-1)+enabled.length)%enabled.length;
        onChange(enabled[next]);
        const buttons=Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
        buttons[next]?.focus();
    }}>{options.map(option => <button key={option} role="tab" tabIndex={value===option?0:-1} disabled={disabled.includes(option)} title={disabled.includes(option)?"This order is not included in the local snapshot":undefined} aria-selected={value === option} onClick={() => onChange(option)}>{icons?.[option]}{option}</button>)}</div>;
}
