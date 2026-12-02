"use client";

import Link from "next/link";
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { ChevronDown, ChevronUp, Flag, Hash, MessageSquare, MoreVertical, Reply, RotateCw, Star, ThumbsDown, ThumbsUp } from "lucide-react";
import { useLocalAccount } from "@/lib/local-account";
import { apiRequest } from "@/shared/api/client";
import { Composer } from "../member/actions";
import { Dialog } from "../dialog";
import { Avatar, RichText } from "./common";
import { DiscussionSort } from "./discussion-sort";

type Vote = { likes: number; dislikes: number; currentVote: -1 | 0 | 1 };
type Post = Vote & {
  id: string;
  title: string;
  body: string;
  rating: number | null;
  createdAt: string;
  replyCount: number;
  author: { id: string; displayName: string; username: string };
};
type Target = { type: "work" | "chapter"; id: string };
type Kind = "comment" | "review";
type Totals = Partial<Record<Kind, number>>;
const relativeDate = new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "short" });

function PostDate({ date }: { date: string }) {
  const timestamp = new Date(date);
  const days = Math.floor(Math.max(0, Date.now() - timestamp.getTime()) / 86400000);
  const fullDate = timestamp.toLocaleDateString("en-GB", { timeZone: "UTC" });
  return <time className="comment-time" dateTime={date} title={fullDate}>
    {days < 7 ? relativeDate.format(-days, "day") : fullDate}
  </time>;
}

function ReviewBody({ post }: { post: Post }) {
  const [expanded, setExpanded] = useState(false);
  const hasPreview = post.body.length > 450 || post.body.split("\n").length > 7;
  const preview = hasPreview && !expanded;
  const id = `review-content-${post.id}`;
  return <>
    <div id={id} className={preview ? "discussion-review-preview" : undefined}>
      <RichText fallback={post.body} />
    </div>
    {hasPreview && <button type="button" className="text-button discussion-read-more" aria-expanded={expanded}
      aria-controls={id} onClick={() => setExpanded(!expanded)}>
      {expanded ? "Show less" : "Read more"} {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
    </button>}
  </>;
}

function DiscussionVotes({ post, signedIn, onChange }: {
  post: Post;
  signedIn: boolean;
  onChange: (vote: Vote) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [login, setLogin] = useState(false);

  async function vote(value: -1 | 1) {
    setBusy(true);
    setError("");
    const remove = post.currentVote === value;
    try {
      const { data } = await apiRequest<Vote>(`/posts/${post.id}/vote`, {
        method: remove ? "DELETE" : "PUT",
        body: remove ? undefined : { value },
        skipAuthRefresh: true,
      });
      onChange({ likes: data.likes, dislikes: data.dislikes, currentVote: data.currentVote });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to save your vote.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <span className="vote-pill">
      <button type="button" className="vote-icon" aria-label="Like" aria-pressed={post.currentVote === 1}
        disabled={busy} onClick={() => signedIn ? void vote(1) : setLogin(true)}><ThumbsUp size={15} /></button>
      <strong aria-label={`${post.likes} likes, ${post.dislikes} dislikes`}>{post.likes - post.dislikes}</strong>
      <button type="button" className="vote-icon" aria-label="Dislike" aria-pressed={post.currentVote === -1}
        disabled={busy} onClick={() => signedIn ? void vote(-1) : setLogin(true)}><ThumbsDown size={15} /></button>
    </span>
    <Dialog open={login} onClose={() => setLogin(false)} title="Log in to vote" className="vote-login-dialog">
      <h2>Log in to vote</h2>
      <p className="muted">Sign in to vote and comment on stories.</p>
      <div className="login-action-buttons"><Link className="button primary" href="/login">Log in</Link><Link className="button secondary" href="/signup">Sign up</Link></div>
    </Dialog>
    {error && <span role="alert">{error}</span>}
  </>;
}

function DiscussionMenu({ postId, signedIn, kind }: { postId: string; signedIn: boolean; kind: Kind }) {
  const [report, setReport] = useState(false);
  const [reason, setReason] = useState("Spam");
  const [feedback, setFeedback] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copyLabel, setCopyLabel] = useState("Copy link here");
  const menuId = `comment-actions-${postId}`;
  const anchor = `--${menuId}`;

  return <>
    <button type="button" className="icon-button comment-more-button" popoverTarget={menuId}
      aria-haspopup="menu" aria-label="More actions" style={{ anchorName: anchor }}
      onClick={() => setCopyLabel("Copy link here")}><MoreVertical size={16} /></button>
    <div id={menuId} className="comment-action-menu" popover="auto" role="menu" aria-label="Discussion actions"
      style={{ positionAnchor: anchor }} onKeyDown={(event) => {
        const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
        const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const last = buttons.length - 1;
        const next = event.key === "Home" ? 0 : event.key === "End" ? last :
          event.key === "ArrowDown" ? (current + 1) % buttons.length : current <= 0 ? last : current - 1;
        buttons[next]?.focus();
      }}>
      <button type="button" role="menuitem" autoFocus onClick={(event) => {
        event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
        setReport(true);
      }}><Flag size={16} /> Report</button>
      <button type="button" role="menuitem" onClick={async () => {
        const url = new URL(location.href);
        if (kind === "review") url.searchParams.set("tab", "reviews");
        else url.searchParams.delete("tab");
        url.hash = `comment-${postId}`;
        try { await navigator.clipboard.writeText(url.href); setCopyLabel("Copied"); }
        catch { setCopyLabel("Copy failed"); }
      }}><Hash size={16} /> <span aria-live="polite">{copyLabel}</span></button>
    </div>
    <Dialog open={report} onClose={() => setReport(false)} title={signedIn ? "Report post" : "Log in to report"}>
      <h2>{signedIn ? "Report post" : "Log in to report"}</h2>
      {!signedIn ? <Link className="button primary" href="/login">Log in</Link> :
        sent ? <p role="status">Report submitted.</p> :
        <form className="member-form" onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setFeedback("");
          try {
            await apiRequest("/reports", { method: "POST", body: { target: { type: "post", id: postId }, reason } });
            setSent(true);
          } catch (error) {
            setFeedback(error instanceof Error ? error.message : "Unable to send report.");
          } finally {
            setBusy(false);
          }
        }}>
          <label>Reason<select value={reason} onChange={(event) => setReason(event.target.value)}>
            {["Spam", "Harassment", "Spoilers", "Other"].map((option) => <option key={option}>{option}</option>)}
          </select></label>
          <button className="button primary" disabled={busy}>Submit report</button>
          {feedback && <p role="alert">{feedback}</p>}
        </form>}
    </Dialog>
  </>;
}

function OwnPostActions({ post, kind, onSaved, onEditComment }: {
  post: Post; kind: Kind; onSaved: () => void; onEditComment: () => void;
}) {
  const [action, setAction] = useState<"edit" | "delete" | null>(null);
  const [body, setBody] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <>
    <button type="button" className="text-button" onClick={() => {
      if (kind === "comment") { onEditComment(); return; }
      setBody(post.body); setTitle(post.title); setError(""); setAction("edit");
    }}>Edit</button>
    <button type="button" className="text-button" onClick={() => { setError(""); setAction("delete"); }}>Delete</button>
    <Dialog open={action !== null} onClose={() => { if (!busy) setAction(null); }}
      className={action === "delete" ? "discussion-delete-dialog" : undefined}
      title={action === "delete" ? `Delete ${kind}` : `Edit ${kind}`}>
      <form className="member-form" onSubmit={async (event) => {
        event.preventDefault();
        if (busy || !action) return;
        setBusy(true);
        setError("");
        try {
          await apiRequest(`/posts/${post.id}`, action === "delete"
            ? { method: "DELETE" } : { method: "PATCH", body: { title, body } });
          setAction(null);
          onSaved();
        } catch (error) {
          setError(error instanceof Error ? error.message : "Unable to save changes.");
        } finally {
          setBusy(false);
        }
      }}>
        <h2>{action === "delete" ? `Delete this ${kind}?` : `Edit ${kind}`}</h2>
        {action === "delete" && <p className="discussion-delete-warning">This can’t be undone.</p>}
        {action === "edit" && <>
          {kind === "review" && <label>Review title<input value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} /></label>}
          <label>Content<textarea rows={5} maxLength={10000} value={body} onChange={(event) => setBody(event.target.value)} /></label>
        </>}
        {action === "delete" ? <div className="discussion-delete-actions">
          <button type="button" className="button secondary" autoFocus disabled={busy} onClick={() => setAction(null)}>Cancel</button>
          <button className="button discussion-delete-confirm" disabled={busy}>Delete</button>
        </div> : <button className="button primary" disabled={busy || !body.trim()}>Save changes</button>}
        {error && <p role="alert">{error}</p>}
      </form>
    </Dialog>
  </>;
}

export function PublicDiscussion({ target, initialTab }: { target: Target; initialTab?: string }) {
  const { user } = useLocalAccount();
  const [kind, setKind] = useState<Kind>(target.type === "work" && initialTab === "reviews" ? "review" : "comment");
  const [totals, setTotals] = useState<Totals>({});
  useEffect(() => {
    setKind(target.type === "work" && initialTab === "reviews" ? "review" : "comment");
  }, [target.type, initialTab]);
  useEffect(() => {
    if (target.type !== "work") return;
    const other = kind === "comment" ? "review" : "comment";
    const controller = new AbortController();
    void apiRequest<Post[]>("/posts", {
      query: { targetType: "work", targetId: target.id, kind: other, limit: 1 },
      signal: controller.signal,
    }).then(({ data, meta }) => {
      if (!controller.signal.aborted)
        setTotals((current) => ({ ...current, [other]: typeof meta.total === "number" ? meta.total : data.length }));
    }).catch(() => {});
    return () => controller.abort();
  }, [target.type, target.id, kind, user?.id]);
  return <section className="book-discussion live-discussion" aria-label={target.type === "work" ? "Story discussion" : "Chapter discussion"}>
    {target.type === "work" && <div className="detail-tabs">
      <button type="button" className={kind === "comment" ? "active" : ""} aria-label="Comments" aria-pressed={kind === "comment"} onClick={() => setKind("comment")}><MessageSquare size={17} /> Comments {totals.comment !== undefined && <span>({totals.comment})</span>}</button>
      <button type="button" className={kind === "review" ? "active" : ""} aria-label="Reviews" aria-pressed={kind === "review"} onClick={() => setKind("review")}><Star size={17} /> Reviews {totals.review !== undefined && <span>({totals.review})</span>}</button>
    </div>}
    <DiscussionPosts key={`${target.id}:${kind}:${user?.id ?? "guest"}`} target={target} kind={kind} setTotals={setTotals} />
  </section>;
}

function DiscussionPosts({ target, kind, parentId, setTotals, onReplyChange, showReplyComposer = false, onReplyPosted }: {
  target: Target; kind: Kind; parentId?: string; setTotals?: Dispatch<SetStateAction<Totals>>;
  onReplyChange?: () => void;
  showReplyComposer?: boolean;
  onReplyPosted?: () => void;
}) {
  const { user } = useLocalAccount();
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [total, setTotal] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [writingReview, setWritingReview] = useState(false);
  const [sort, setSort] = useState(kind === "review" ? "Top" : "New");
  const { type, id } = target;

  useEffect(() => {
    const controller = new AbortController();
    setLoadError(false);
    apiRequest<Post[]>("/posts", {
      query: {
        targetType: type, targetId: id, kind, parentId, page,
        sort: sort === "Worst" ? "top" : sort.toLowerCase(),
        order: sort === "Worst" ? "asc" : undefined,
      },
      signal: controller.signal,
    }).then(({ data, meta }) => {
      if (controller.signal.aborted) return;
      setPosts(data);
      setHasNext(meta.hasNext === true);
      const count = typeof meta.total === "number" ? meta.total : data.length;
      setTotal(count);
      setTotals?.((current) => ({ ...current, [kind]: count }));
    }).catch(() => {
      if (!controller.signal.aborted) setLoadError(true);
    });
    return () => controller.abort();
  }, [type, id, kind, parentId, page, refresh, sort, user?.id, setTotals]);

  useEffect(() => {
    if (posts?.length && location.hash.startsWith("#comment-"))
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [posts?.length]);

  async function submit({ body, title, rating }: { body: string; title: string; rating: number | null }) {
    await apiRequest("/posts", {
      method: "POST",
      skipAuthRefresh: true,
      body: { kind, target, parentId, title, body, rating },
    });
    setWritingReview(false);
    setPage(1);
    setRefresh((value) => value + 1);
    onReplyChange?.();
    onReplyPosted?.();
  }

  return <div id={parentId ? `replies-${parentId}` : undefined}
    className={kind === "review" ? "reviews-list" : parentId ? "comment-replies" : "comments-section"}>
    {kind === "review" ? <>
      <h2><Star size={20} /> Reviews <span className="comment-count">({total})</span></h2>
      {user ? <>
        <button type="button" className="button secondary" aria-expanded={writingReview} onClick={() => setWritingReview(!writingReview)}>
          {!writingReview && <Star size={15} aria-hidden="true" />} {writingReview ? "Cancel" : "Write a review"}
        </button>
        {writingReview && <Composer scope={id} kind="review" submitToServer={submit} />}
      </> : <p className="conversation-prompt"><Link href="/login">Log in</Link> to write a review.</p>}
    </> : <>
      {!parentId && <div className="section-heading">
        <h2><MessageSquare size={20} aria-hidden="true" /> Comments <span className="comment-count">({total})</span></h2>
      </div>}
      {(!parentId || showReplyComposer) && <Composer scope={id} submitToServer={submit} reply={!!parentId} />}
    </>}
    {!parentId && (kind === "review" || !!posts?.length) && <div className="comment-tools">
      <DiscussionSort label={kind === "review" ? "Sort reviews" : "Sort comments"} value={sort}
        onChange={(value) => { setPage(1); setSort(value); }} />
      {kind === "comment" && <button type="button" className="icon-button" aria-label="Refresh comments" onClick={() => setRefresh((value) => value + 1)}><RotateCw size={16} /></button>}
    </div>}
    {loadError ? <p role="alert">Unable to load discussion. <button type="button" onClick={() => setRefresh((value) => value + 1)}>Retry</button></p>
      : posts === null ? parentId ? null : <p role="status">Loading…</p>
      : posts.length === 0 ? parentId ? null : <p className="empty-state">No {`${kind}s`} yet.</p>
      : posts.map((post) => {
        const author = <Link className="person-name" href={`/u/${encodeURIComponent(post.author.username)}`}>
          {post.author.displayName || post.author.username}
        </Link>;
        const date = <PostDate date={post.createdAt} />;
        const expanded = opened === post.id;
        const reply = !parentId && user && <button type="button" className="text-button discussion-reply-action"
          aria-expanded={expanded} aria-controls={expanded || post.replyCount > 0 ? `replies-${post.id}` : undefined}
          onClick={() => setOpened(expanded ? null : post.id)}>
          <Reply size={14} aria-hidden="true" />
          {expanded ? "Cancel reply" : "Reply"}
        </button>;
        const actions = <div className="comment-footer">
          <DiscussionVotes post={post} signedIn={!!user} onChange={(vote) =>
            setPosts((current) => current?.map((item) => item.id === post.id ? { ...item, ...vote } : item) ?? null)
          } />
          {reply}
          {!user && !parentId && <Link href="/login" className="text-button discussion-reply-action"><Reply size={14} aria-hidden="true" /> Reply</Link>}
          {user?.id === post.author.id && <OwnPostActions post={post} kind={kind} onEditComment={() => setEditing(post.id)} onSaved={() => {
            setPage(1);
            setRefresh((value) => value + 1);
            onReplyChange?.();
          }} />}
        </div>;
        const menu = <span className="discussion-item-menu"><DiscussionMenu postId={post.id} signedIn={!!user} kind={kind} /></span>;
        return <div className={kind === "comment" ? "comment-thread discussion-comment-thread" : "discussion-review-thread"} key={post.id}>
          {kind === "review" ? <article id={`comment-${post.id}`} className="review-card review-preview discussion-review">
            <header className="review-card-header">
              <Avatar person={null} size={32} /> {author} <small>{date}</small>
              <span className="review-score"><strong>{post.rating?.toFixed(1) ?? "—"}</strong> <span>/ 10</span></span>
              {menu}
            </header>
            {post.title && <h3>{post.title}</h3>}
            <ReviewBody post={post} />
            {actions}
          </article> : <article id={`comment-${post.id}`} className="comment-item">
            <Avatar person={null} />
            <div className="comment-content">
              <div className="comment-meta">{author}<small>{date}</small>{menu}</div>
              {editing === post.id && user?.id === post.author.id ? <div className="discussion-inline-edit">
                <Composer key={post.id} scope={id} editBody={post.body} submitToServer={async ({ body }) => {
                  const { data } = await apiRequest<Post>(`/posts/${post.id}`, { method: "PATCH", body: { body } });
                  setPosts((current) => current?.map((item) => item.id === post.id ? data : item) ?? null);
                  setEditing(null);
                }} />
                <button type="button" className="text-button" onClick={() => setEditing(null)}>Cancel</button>
              </div> : <><RichText fallback={post.body} />{actions}</>}
            </div>
          </article>}
          {!parentId && (expanded || post.replyCount > 0) && <DiscussionPosts target={target} kind="comment" parentId={post.id}
            showReplyComposer={expanded} onReplyPosted={() => setOpened(null)}
            onReplyChange={() => setRefresh((value) => value + 1)} />}
        </div>;
      })}
    {(page > 1 || hasNext) && <nav aria-label="Discussion pages">
      <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
      <button type="button" disabled={!hasNext} onClick={() => setPage(page + 1)}>Next</button>
    </nav>}
  </div>;
}
