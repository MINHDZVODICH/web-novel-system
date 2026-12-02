"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowUp, Bookmark, Flag, Plus, Smile, ThumbsDown, ThumbsUp } from "lucide-react";
import { useLocalAccount } from "@/lib/local-account";
import { Dialog } from "../dialog";
import { safeMedia, readImage, useMember, type MemberPost } from "./member-provider";

export function MemberVote({ target, score, likeIcons = true }: { target: string; score: number; likeIcons?: boolean }) {
  const { user } = useLocalAccount(), member = useMember(); const [login, setLogin] = useState(false); const value = user ? member.data.votes[target] || 0 : 0;
  function vote(next: number) { if (!user) { setLogin(true); return; } member.update(d => { if (d.votes[target] === next) delete d.votes[target]; else d.votes[target] = next; return d; }); }
  return <><span className="vote-pill"><button className="vote-icon" aria-label={likeIcons ? "Like" : "Upvote"} aria-pressed={value === 1} onClick={() => vote(1)}>{likeIcons ? <ThumbsUp size={15}/> : "↑"}</button><strong>{score + value}</strong><button className="vote-icon" aria-label={likeIcons ? "Dislike" : "Downvote"} aria-pressed={value === -1} onClick={() => vote(-1)}>{likeIcons ? <ThumbsDown size={15}/> : "↓"}</button></span><Dialog open={login} onClose={() => setLogin(false)} title="Log in to vote" className="vote-login-dialog"><h2>Log in to vote</h2><p className="muted">Sign in to follow readers, vote, and comment on stories.</p><div className="login-action-buttons"><Link className="button primary" href="/login">Log in</Link><Link className="button secondary" href="/signup">Sign up</Link></div></Dialog></>;
}
export function SaveAction({ target, label = "Save" }: { target: string; label?: string }) {
  const { user } = useLocalAccount(), member = useMember(); const [open, setOpen] = useState(false); const saved = !!user && member.data.saved.includes(target);
  return <><button className="vote-pill" aria-pressed={saved} onClick={() => { if (!user) setOpen(true); else member.update(d => { d.saved = saved ? d.saved.filter(k => k !== target) : [...d.saved, target]; return d; }); }}><Bookmark size={14}/>{saved ? "Saved" : label}</button><Dialog open={open} onClose={() => setOpen(false)} title="Log in to save"><h2>Log in to save</h2><Link href="/login" className="button primary">Log in</Link></Dialog></>;
}
export function ReportAction({ target, label = "Report", submit }: {
  target: string;
  label?: string;
  submit?: (reason: string) => Promise<unknown>;
}) {
  const { user } = useLocalAccount(), member = useMember();
  const [open, setOpen] = useState(false), [reason, setReason] = useState("Spam");
  const [details, setDetails] = useState(""), [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");

  async function send() {
    if (busy) return;
    const description = details.trim().slice(0, 998 - reason.length);
    const text = description ? `${reason}: ${description}` : reason;
    if (!submit) {
      if (member.update(data => {
        data.reports.push({ target, reason: text, created: new Date().toISOString() });
        return data;
      })) setSent(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await submit(text);
      setSent(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not submit the report.");
    } finally {
      setBusy(false);
    }
  }

  return <><button className="button secondary" onClick={() => setOpen(true)}><Flag size={15}/>{label}</button>
    <Dialog open={open} onClose={() => setOpen(false)} title="Report">
      <h2>Report</h2>
      {!user ? <Link href="/login">Log in to report</Link>
        : sent ? <p role="status">{submit ? "Report submitted." : "Report saved to the local moderation queue."}</p>
        : <form className="member-form" onSubmit={event => { event.preventDefault(); void send(); }}>
          <label>Reason<select value={reason} onChange={event => setReason(event.target.value)}>
            {["Spam", "Harassment", "Spoilers", "Inappropriate content", "Other"].map(option => <option key={option}>{option}</option>)}
          </select></label>
          <label>Details<textarea maxLength={1000 - reason.length - 2} value={details} onChange={event => setDetails(event.target.value)}/></label>
          <button className="button primary" disabled={busy}>Submit report</button>
          {error && <p role="alert">{error}</p>}
          {!submit && <p className="muted">Local demo: reports are stored on this device.</p>}
        </form>}
    </Dialog></>;
}
export function Composer({ scope, kind = "comment", parentId, onDone, initial, titleRequired = false, submitToServer, reply = false, editBody }: { scope: string; kind?: MemberPost["kind"]; parentId?: number; onDone?: (id: number) => void; initial?: MemberPost; titleRequired?: boolean; submitToServer?: (post: { body: string; title: string; rating: number | null }) => Promise<void>; reply?: boolean; editBody?: string }) {
  const [posting, setPosting] = useState(false);
  const [showFormatting, setShowFormatting] = useState(false);
  const compact = !!submitToServer && kind === "comment";
  const { user } = useLocalAccount(), member = useMember(); const [body, setBody] = useState(editBody ?? initial?.body ?? ""), [title, setTitle] = useState(initial?.title || ""), [rating, setRating] = useState(String(initial?.rating || "")), [attachment, setAttachment] = useState(initial?.attachment || ""), [feedback, setFeedback] = useState(""), [emoji, setEmoji] = useState(false), [gif, setGif] = useState(false), [gifQuery, setGifQuery] = useState(""), [tags, setTags] = useState(initial?.tags || []);
  const input = useRef<HTMLTextAreaElement>(null); const max = kind === "review" ? 2500 : 10000;
  if (!user) return <p className="conversation-prompt"><Link href="/login">Log in</Link> {kind === "review" ? "to write a review." : "to join the conversation."}</p>;
  function insert(before: string, after = "") { const el = input.current; const start = el?.selectionStart || 0, end = el?.selectionEnd || 0; setBody((body.slice(0, start) + before + body.slice(start, end) + after + body.slice(end)).slice(0, max)); el?.focus(); }
  return <form className={compact ? "member-composer compact-discussion-composer" : "member-composer"} onSubmit={async e => {
    e.preventDefault();
    if (posting) return;
    const post = { scope, kind, body, title: title.trim(), rating: kind === "review" ? Number(rating) : null, parentId, attachment, tags };
    if (submitToServer) {
      setPosting(true);
      setFeedback("");
      try {
        await submitToServer(post);
        setBody("");
        setTitle("");
        setRating("");
        setFeedback("Posted.");
      } catch (error) {
        setFeedback(error instanceof Error ? error.message : "Unable to post. Try again.");
      } finally {
        setPosting(false);
      }
      return;
    }
    let id: number | null = null;
    if (initial) {
      if (member.update(d => { const p = d.posts.find(p => p.id === initial.id); if (p) Object.assign(p, post, { edited: true }); return d; })) id = initial.id;
    } else id = member.addPost(post);
    if (id) { setBody(""); setTitle(""); setAttachment(""); setFeedback(initial ? "Changes saved." : "Posted."); onDone?.(id); }
    else setFeedback("Could not save. Check your content and browser storage.");
  }}>
    {(kind === "review" || titleRequired) && <input aria-label={kind === "review" ? "Review title" : "Post title"} placeholder={kind === "review" ? "Review title" : "Title"} required={titleRequired} maxLength={200} value={title} onChange={e => setTitle(e.target.value)}/>}
    {kind === "review" && <label className="member-row">Rating<input aria-label={submitToServer ? "Rating out of 10" : "Review rating"} placeholder="1–10" type="number" min={1} max={10} step={submitToServer ? 1 : 0.1} required value={rating} onChange={e => setRating(e.target.value)}/> / 10</label>}
    {kind === "post" && <div className="member-row"><span>Tags {tags.length}/3</span>{["Discussion", "News"].map(t => <button type="button" key={t} className="button secondary" aria-pressed={tags.includes(t)} onClick={() => setTags(tags.includes(t) ? tags.filter(v => v !== t) : [...tags, t].slice(0, 3))}>{t}</button>)}</div>}
    {compact && <button type="button" className="icon-button discussion-format-toggle" aria-label="Formatting options"
      aria-expanded={showFormatting} onClick={() => setShowFormatting(!showFormatting)}><Plus size={18} /></button>}
    {(!compact || showFormatting) && <div className="member-editor-tools">{[["Bold", "**", "**"], ["Italic", "_", "_"], ["Code", "`", "`"], ["Spoiler", "||", "||"]].map(([name, before, after]) => <button key={name} type="button" aria-label={name} onClick={() => insert(before, after)}>{name}</button>)}</div>}
    <textarea ref={input} autoFocus={editBody !== undefined} aria-label={initial || editBody !== undefined ? "Edit content" : submitToServer ? `Write a ${kind === "review" ? "review" : reply ? "reply" : "comment"}` : kind === "review" ? "Review content" : kind === "chat" ? "Chat message" : kind === "post" ? "Post content" : parentId ? "Reply content" : "Comment content"} placeholder={parentId || reply ? "Write a reply…" : compact ? "Share your thoughts…" : "Write something…"} maxLength={max} value={body} onChange={e => setBody(e.target.value)} rows={compact ? Math.min(5, body.split("\n").length) : kind === "review" || kind === "post" ? 6 : 3}/>
    {compact ? <div className="discussion-compose-actions">
      <button type="button" className="icon-button" aria-label="Emoji" aria-expanded={emoji} onClick={() => setEmoji(!emoji)}><Smile size={18} /></button>
      <button className="button primary discussion-send" aria-label={editBody !== undefined ? "Save changes" : reply ? "Post reply" : "Post comment"} disabled={posting || !body.trim() || body.trim() === editBody}><ArrowUp size={17} /></button>
    </div> : <>
    {attachment && <div className="member-attachment"><img src={attachment} alt="Attachment preview"/><button type="button" className="button secondary" onClick={() => setAttachment("")}>Remove attachment</button></div>}
    <div className="member-row"><small>{body.length}/{max}</small>{!submitToServer && <><label className="button secondary">Image<input aria-label="Attach image" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={async e => { try { if (e.target.files?.[0]) setAttachment(await readImage(e.target.files[0])); } catch (e) { setFeedback(e instanceof Error ? e.message : "Invalid image."); } }} hidden/></label><button type="button" className="button secondary" aria-label="Add a GIF" onClick={() => setGif(!gif)}>GIF</button></>}<button type="button" className="button secondary" aria-label="Emoji" aria-expanded={emoji} onClick={() => setEmoji(!emoji)}><Smile size={18} aria-hidden="true" /></button><button className="button primary" disabled={posting || (!body.trim() && !attachment)}>{initial ? "Save changes" : kind === "review" ? "Post review" : submitToServer ? reply ? "Post reply" : "Post comment" : "Post"}</button></div>
    </>}
    {emoji && <div className="member-row" aria-label="Emoji picker">{["😀", "❤️", "🔥", "👍", "📖", "😭", "🎉", "👀"].map(e => <button type="button" className="icon-button" key={e} onClick={() => { insert(e); setEmoji(false); }}>{e}</button>)}</div>}
    {gif && <div className="member-panel"><label>Search local GIFs<input value={gifQuery} onChange={e => setGifQuery(e.target.value)} placeholder="Search GIFs"/></label>{(!gifQuery || "joyboy celebration".includes(gifQuery.toLowerCase())) && <button type="button" className="member-gif" onClick={() => { setAttachment("/assets/public/banners-32399-557335c415f25833.webp"); setGif(false); }}><img src="/assets/public/banners-32399-557335c415f25833.webp" alt="Joyboy celebration"/></button>}<p className="muted">Local media library.</p></div>}
    <p role="status">{feedback}</p>
  </form>;
}
export function Attachment({ src }: { src?: string }) { return safeMedia(src) ? <img className="member-post-image" src={src} alt="Attached image"/> : null; }
