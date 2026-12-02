"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  Eye,
  NotebookText,
  PenLine,
  Star,
  Tag,
  Tags,
} from "lucide-react";
import {
  bookAuthorsOf,
  bookKey,
  bookPath,
  bookReference,
  getBookChapters,
  type Book,
  type BookDetail,
} from "@/lib/public-data";
import {
  saveProgress,
  useReadingHistory,
  useSavedIds,
  type ReadingProgress,
} from "@/lib/history";
import { usePreferences } from "../preferences";
import { accountStorageKey, useLocalAccount } from "@/lib/local-account";
import { useMember, asComment } from "../member/member-provider";
import { useLocalRatings } from "@/lib/local-ratings";
import { chapterTitle } from "@/lib/chapter-label";
import { apiRequest } from "@/shared/api/client";
import { formatCompactNumber, type PublicWork } from "@/features/catalog/public-catalog-adapter";
import { BookChaptersSection } from "./book-chapters-section";
import { PublicDiscussion } from "./public-discussion";
import { BookDiscussionSection } from "./book-discussion-section";
import { BookAsideActions } from "./book-aside-actions";

const recentVisitViewAt = new Map<string, number>();

export function BookDetails({
  book,
  detail,
  initialTab = "comments",
  localInfo,
  previewBackHref,
}: {
  book: Book;
  detail: BookDetail | null;
  initialTab?: string;
  localInfo?: { author: string; warning: string };
  previewBackHref?: string;
}) {
  const { bookmarks, toggleBookmark } = usePreferences();
  const { user } = useLocalAccount();
  const member = useMember();
  const key = bookKey(book),
    path = bookPath(book);

  const read = useSavedIds("chikari-read:" + key);
  const history = useReadingHistory();
  const [undoBuffer, setUndoBuffer] = useState<{
    ids: string[];
    progress?: ReadingProgress;
    owner: string;
  } | null>(null);
  const router = useRouter();
  const [undoError, setUndoError] = useState("");
  const clearButton = useRef<HTMLButtonElement>(null),
    undoButton = useRef<HTMLButtonElement>(null);
  const tagsRef = useRef<HTMLDivElement>(null);
  const [tagsExpanded, setTagsExpanded] = useState(false);
  const [hasTagOverflow, setHasTagOverflow] = useState(false);
  const [liveMetrics, setLiveMetrics] = useState<{
    workId?: string;
    rating: number | null;
    ratingCount: number;
    viewCount: number;
    bookmarkCount: number;
  }>({
    workId: book.workId,
    rating: detail?.rating ?? null,
    ratingCount: detail?.ratingCount ?? 0,
    viewCount: book.viewCount ?? 0,
    bookmarkCount: detail?.bookmarkCount ?? 0,
  });

  useEffect(() => {
    setLiveMetrics({
      workId: book.workId,
      rating: detail?.rating ?? null,
      ratingCount: detail?.ratingCount ?? 0,
      viewCount: book.viewCount ?? 0,
      bookmarkCount: detail?.bookmarkCount ?? 0,
    });
  }, [book.workId, book.viewCount, detail?.rating, detail?.ratingCount, detail?.bookmarkCount]);

  useEffect(() => {
    if (!book.workId || previewBackHref) return;
    const now = Date.now();
    const last = recentVisitViewAt.get(book.workId) ?? 0;
    if (now - last < 500) return;
    recentVisitViewAt.set(book.workId, now);
    const workId = book.workId;
    const controller = new AbortController();
    apiRequest<{ workId: string; viewCount: number; bookmarkCount: number }>(
      `/works/${encodeURIComponent(workId)}/views`,
      { method: "POST", signal: controller.signal },
    )
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        setLiveMetrics((prev) =>
          prev.workId === workId
            ? { ...prev, viewCount: data.viewCount, bookmarkCount: data.bookmarkCount }
            : prev,
        );
      })
      .catch(() => {});
    return () => controller.abort();
  }, [book.workId, previewBackHref]);

  const refreshWorkMetrics = useCallback(() => {
    if (!book.workId) return;
    const workId = book.workId;
    apiRequest<PublicWork>(`/works/${encodeURIComponent(workId)}`)
      .then(({ data }) => {
        setLiveMetrics({
          workId,
          rating: data.rating,
          ratingCount: data.ratingCount,
          viewCount: data.viewCount,
          bookmarkCount: data.bookmarkCount,
        });
        router.refresh();
      })
      .catch(() => {});
  }, [book.workId, router]);

  const [serverProgress, setServerProgress] = useState<{
    identity: string;
    entry: { number: number; updatedAt: string } | null;
  } | null>(null);
  const historyIdentity =
    user && book.workId && !previewBackHref ? `${user.id}:${book.workId}` : null;

  useEffect(() => {
    if (!historyIdentity || !book.workId) return;
    const controller = new AbortController();
    apiRequest<{ number: number; updatedAt: string } | null>(
      `/me/history/${encodeURIComponent(book.workId)}`,
      { signal: controller.signal },
    )
      .then(({ data }) => {
        if (!controller.signal.aborted) {
          setServerProgress({ identity: historyIdentity, entry: data });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setServerProgress({ identity: historyIdentity, entry: null });
        }
      });
    return () => controller.abort();
  }, [historyIdentity, book.workId]);

  useEffect(() => {
    setUndoBuffer(null);
    setUndoError("");
    setTagsExpanded(false);
  }, [key, user?.id, user?.username]);

  useEffect(() => {
    if (!undoBuffer) return;
    const timer = setTimeout(() => {
      if (document.activeElement === undoButton.current)
        clearButton.current?.focus();
      setUndoBuffer(null);
      setUndoError("");
    }, 8000);
    return () => clearTimeout(timer);
  }, [undoBuffer]);

  function clearHistory() {
    const owner = accountStorageKey("chikari-read:" + key),
      previous = undoBuffer?.owner === owner ? undoBuffer : null;
    setUndoBuffer({
      owner,
      ids: [...new Set([...(previous?.ids || []), ...read.ids])],
      progress:
        history.history.find((p) => p.key === key) || previous?.progress,
    });
    setUndoError("");
    read.replace([]);
    history.clear(key);
  }

  function undoHistory() {
    if (
      !undoBuffer ||
      undoBuffer.owner !== accountStorageKey("chikari-read:" + key)
    )
      return;
    read.replace([...new Set([...read.ids, ...undoBuffer.ids])]);
    if (
      undoBuffer.progress &&
      !history.history.some((p) => p.key === key) &&
      !saveProgress(undoBuffer.progress)
    ) {
      setUndoError(
        "Could not restore reading progress. Allow browser storage and try Undo again.",
      );
      return;
    }
    setUndoBuffer(null);
    setUndoError("");
    clearButton.current?.focus();
  }

  const ratings = useLocalRatings();
  const hasServerDetail = !!detail && !localInfo;
  const sourceChapters = localInfo
    ? (detail?.chapters || []).map((c) => ({
        ...c,
        title: chapterTitle(c.number, c.title),
        age: new Date(c.created).toLocaleDateString("en-GB", { timeZone: "UTC" }),
      }))
    : hasServerDetail
      ? (detail.chapters || []).map((c) => ({
          ...c,
          title: book.medium === "novel" ? chapterTitle(c.number, c.title) : c.title,
          age: c.created ? new Date(c.created).toLocaleDateString("en-GB", { timeZone: "UTC" }) : "",
        }))
      : getBookChapters(book).map((c) =>
          book.medium === "novel"
            ? { ...c, title: chapterTitle(c.number, c.title) }
            : c,
        );

  const captured = !!detail?.sourceUrl || hasServerDetail;

  useEffect(() => {
    const el = tagsRef.current;
    if (!el || tagsExpanded) return;
    const checkOverflow = () => {
      setHasTagOverflow(el.scrollHeight > el.clientHeight + 2);
    };
    checkOverflow();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(checkOverflow);
    observer.observe(el);
    return () => observer.disconnect();
  }, [tagsExpanded, detail?.tags, captured, localInfo]);

  const localRating = ratings[key];
  const seedComments = localInfo || captured ? [] : bookReference.comments;
  const seedCount = localInfo || captured ? 0 : bookReference.commentCount;
  const saved = bookmarks.includes(key);
  const capturedAuthors = hasServerDetail ? [] : bookAuthorsOf(book);
  const capturedAuthor = capturedAuthors.find((a) => a.role === "author") || capturedAuthors[0];
  const authorName =
    localInfo?.author || detail?.authors[0]?.name || capturedAuthor?.name || "Unknown author";
  const authorHref = localInfo
    ? `/u/${encodeURIComponent(localInfo.author)}`
    : captured
      ? `/authors/${encodeURIComponent(detail?.authors[0]?.slug || capturedAuthor?.slug || "")}`
    : capturedAuthor
      ? `/u/${encodeURIComponent(capturedAuthor.slug)}`
      : detail?.authors[0]
        ? `/u/${encodeURIComponent(detail.authors[0].slug)}`
        : null;

  const reviews = [
    ...(localInfo || captured ? [] : bookReference.reviews),
    ...member.data.posts
      .filter((p) => p.scope === path && p.kind === "review")
      .map((p) => asComment(p, member.person)),
  ].map((review) => ({
    ...review,
    commentCount:
      review.commentCount +
      member.data.posts.filter(
        (p) =>
          p.kind === "comment" &&
          p.scope ===
            path +
              "/reviews/" +
              (member.data.posts.some((p) => p.id === review.id)
                ? "local-"
                : "") +
              review.id,
      ).length,
  }));

  const allRead =
    sourceChapters.length > 0 &&
    sourceChapters.every((chapter) => read.ids.includes(String(chapter.number)));
  const localProgress = history.history.find((p) => p.key === key);
  const activeServerProgress =
    historyIdentity && serverProgress?.identity === historyIdentity
      ? serverProgress.entry
      : null;
  const serverUpdatedMs = activeServerProgress
    ? Date.parse(activeServerProgress.updatedAt)
    : Number.NaN;
  const lastReadChapter =
    activeServerProgress &&
    (!localProgress ||
      (Number.isFinite(serverUpdatedMs) && serverUpdatedMs >= localProgress.updated))
      ? activeServerProgress.number
      : localProgress?.chapter;

  return (
    <>
      <div className="breadcrumbs">
        <Link href={previewBackHref || (book.medium === "novel" ? "/novels" : "/")}>
          <ChevronLeft size={15} />
          {previewBackHref ? "Manage novel" : "Home"}
        </Link>
        {previewBackHref && <span>Owner preview</span>}
      </div>

      <h1 className="page-title">{book.title}</h1>

      <div className="detail-layout">
        <BookAsideActions
          book={book}
          sourceChapters={sourceChapters}
          path={path}
          user={user}
          saved={saved}
          toggleBookmark={toggleBookmark}
          bookKeyStr={key}
          allRead={allRead}
          read={read}
          chapters={sourceChapters}
          clearHistory={clearHistory}
          clearButtonRef={clearButton}
          lastReadChapter={lastReadChapter}
          onMutated={refreshWorkMetrics}
          previewOnly={Boolean(previewBackHref)}
        />

        <div className="detail-info">
          {undoBuffer && (
            <div className="history-undo">
              <span role="status">
                Reading history cleared.{undoError && ` ${undoError}`}
              </span>
              <button ref={undoButton} onClick={undoHistory}>
                Undo
              </button>
            </div>
          )}

          <div className="genre-links">
            <Tags size={17} />
            {(localInfo || captured
              ? detail?.genres.map((g) => g.name) || []
              : [
                  "Action",
                  "Adventure",
                  "Comedy",
                  "Fantasy",
                  "Mystery",
                  "Romance",
                  "Slice of Life",
                  "Supernatural",
                  "Tragedy",
                ]
            ).map((name, i) => (
              <span key={name}>
                {i > 0 && <span className="genre-dot">•</span>}
                <Link
                  href={`/search?medium=${book.medium}&genre=${localInfo || captured ? detail?.genres.find((g) => g.name === name)?.slug : name.toLowerCase().replaceAll(" ", "_")}`}
                >
                  {name}
                </Link>
              </span>
            ))}
          </div>

          {captured ? (
            !!detail?.tags.length && (
              <div className="tag-chips-wrap">
                <div
                  ref={tagsRef}
                  className={`tag-chips${tagsExpanded ? "" : " is-collapsed"}`}
                >
                  <Tag size={16} aria-hidden="true" />
                  {detail.tags.map((tag) => (
                    <span key={tag.id}>{tag.name}</span>
                  ))}
                </div>
                {(hasTagOverflow || tagsExpanded) && (
                  <button
                    type="button"
                    className="tag-chips-toggle"
                    aria-expanded={tagsExpanded}
                    onClick={() => setTagsExpanded((v) => !v)}
                  >
                    {tagsExpanded ? "Less" : "More"}
                  </button>
                )}
              </div>
            )
          ) : (
            !localInfo && (
              <div className="tag-chips">
                <Tag size={16} aria-hidden="true" />
                <span>Fanfiction</span>
              </div>
            )
          )}

          <div className="detail-stats">
            {!previewBackHref && (
              <>
                <div>
                  <strong>
                    <Star size={16} fill="currentColor" />
                    {captured
                      ? ((liveMetrics.rating ?? detail?.sourceRating ?? 0).toFixed(1))
                      : localInfo
                        ? (localRating?.average ?? 0).toFixed(1)
                        : "8.2"}
                  </strong>
                  <span>rating ({captured ? liveMetrics.ratingCount : localInfo ? localRating?.count || 0 : 4})</span>
                </div>
                <div
                  className="detail-views-stat"
                  title={(captured ? liveMetrics.viewCount : 0).toLocaleString("en-US")}
                >
                  <strong>
                    <Eye size={16} />
                    {captured ? formatCompactNumber(liveMetrics.viewCount) : localInfo ? "0" : "7.1K"}
                  </strong>
                  <span>views</span>
                </div>
              </>
            )}
            <div>
              <strong>
                <NotebookText size={16} />
                {captured ? book.chapters ?? "—" : localInfo ? sourceChapters.length : 121}
              </strong>
              <span>chapters</span>
            </div>
          </div>

          <dl className="detail-metadata">
            <div>
              <dt>Type</dt>
              <dd>{book.medium === "novel" ? "Novel" : book.type ? book.type[0].toUpperCase() + book.type.slice(1) : "Comic"}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                {localInfo || captured
                  ? book.status === "releasing"
                    ? "Ongoing"
                    : book.status === "hiatus"
                      ? "On hiatus"
                      : book.status === "completed"
                        ? "Completed"
                        : "Draft"
                  : "Releasing"}
              </dd>
            </div>
            <div>
              <dt>Year</dt>
              <dd>{book.year || "—"}</dd>
            </div>
            <div>
              <dt>Author</dt>
              <dd>
                {previewBackHref ? detail?.authors.map(({ slug, name }) => (
                  <span key={slug} className="author-chip"><PenLine size={14} aria-hidden="true" />{name}</span>
                )) : captured && detail?.authors.length ? detail.authors.map(a=><Link key={a.slug+":"+a.role} className="author-chip" href={`/authors/${encodeURIComponent(a.slug)}`} title={a.role}><PenLine size={14} aria-hidden="true"/>{a.name}</Link>) : authorHref ? (
                  <Link className="author-chip" href={authorHref} title={`${authorName}'s profile`}>
                    <PenLine size={14} aria-hidden="true" />
                    {authorName}
                  </Link>
                ) : (
                  <span className="author-chip">
                    <PenLine size={14} aria-hidden="true" />
                    {authorName}
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt>Language</dt>
              <dd>{book.language || "English"}</dd>
            </div>
          </dl>

          <div className="synopsis">
            {localInfo || captured
              ? detail?.description
              : "Ladies and gents, welcome to the world of Shadow Slave—where nightmare creatures lurk in every shadow of the Dream Realm, yearning to feed on the minds and bodies of the Awakened who dare to venture. Humanity? Oh, they're hanging on by a thread, slowly being swallowed by the Nightmare Spell.\n\nOur MC? Meet Asher — a clueless idiot who one day gets transported into Shadow Slave. Is he horrified? Worried about being mauled by some monstrous beast? Not at all. This dumbass is thrilled to be inside his favorite novel."}
          </div>

          {localInfo?.warning && (
            <p className="local-novel-note">{localInfo.warning}</p>
          )}

          <BookChaptersSection
            chapters={sourceChapters}
            path={path}
            read={read}
            readOnly={Boolean(previewBackHref)}
          />
        </div>
      </div>

      {!previewBackHref && (book.workId ? <PublicDiscussion target={{ type: "work", id: book.workId }} initialTab={initialTab} /> : <BookDiscussionSection
        path={path}
        initialTab={initialTab}
        seedComments={seedComments}
        seedCount={seedCount}
        reviews={reviews}
        member={member}
        user={user}
      />)}
    </>
  );
}
