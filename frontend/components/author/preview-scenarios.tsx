"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  asBook,
  ownedWorkToManuscript,
  publishedChapters,
  useAuthor,
} from "./author-store";
import { getOwnedNovel, getWorkStatistics } from "@/features/author/api";
import type { OwnedWork, WorkStatistics } from "@/features/author/models";
import { listOwnedPublishedChapters } from "@/features/chapters/api";
import type { OwnedPublishedChapterSummary } from "@/features/chapters/models";
import { normalizeMediaUrl } from "@/features/catalog/public-catalog-adapter";
import { useLocalAccount } from "@/lib/local-account";
import type { BookDetail } from "@/lib/public-data";
import { BookDetails } from "../public/book-detail";

export function OwnedNovelPreview({ id }: { id: string }) {
  const { user } = useLocalAccount();
  const ownerId = user?.id;
  const [preview, setPreview] = useState<{
    work: OwnedWork;
    chapters: OwnedPublishedChapterSummary[];
  } | null>();
  useEffect(() => {
    if (!ownerId) return;
    const controller = new AbortController();
    const { signal } = controller;
    setPreview(undefined);
    void (async () => {
      try {
        const work = await getOwnedNovel(id, signal);
        if (work.owner?.id !== ownerId || work.locked) {
          if (!signal.aborted) setPreview(null);
          return;
        }
        const chapters = work.publishedChapterCount
          ? await listOwnedPublishedChapters(id, signal)
          : [];
        if (!signal.aborted) setPreview({ work, chapters });
      } catch {
        if (!signal.aborted) setPreview(null);
      }
    })();
    return () => controller.abort();
  }, [id, ownerId]);

  const backHref = `/author/works/${id}`;
  if (preview === undefined) {
    return <main id="main-content" className="main"><p role="status">Loading preview…</p></main>;
  }
  const owner = preview?.work.owner;
  if (!preview || !owner || preview.work.id !== id.toLowerCase() || owner.id !== ownerId) {
    return <main id="main-content" className="main"><h1>Preview unavailable</h1></main>;
  }

  const { work, chapters } = preview;
  const book = {
    ...asBook(ownedWorkToManuscript(work)),
    slug: work.slug,
    image: normalizeMediaUrl(work.coverUrl),
    year: work.releaseYear,
    chapters: work.publishedChapterCount,
  };
  const detail: BookDetail = {
    ...book,
    chapterCount: work.publishedChapterCount,
    banner: "",
    description: work.synopsis,
    genres: work.genres,
    authors: work.authors.length
      ? work.authors.map(({ name, slug }) => ({ name, slug, role: "author" }))
      : [{
          name: owner.penName || owner.displayName || owner.username,
          slug: owner.username,
          role: "author",
        }],
    tags: work.tags.map(({ name }, index) => ({ id: index + 1, name })),
    altTitles: [],
    ratingCount: 0,
    chapters: chapters.map(({ id, number, title, publishedAt }) => (
      { id, number, title, created: publishedAt }
    )),
    reviews: [],
    comments: [],
  };
  return (
    <main id="main-content" className="main detail-page">
      <BookDetails book={book} detail={detail} previewBackHref={backHref} />
    </main>
  );
}

export function NovelStatistics({ id }: { id: string }) {
  const author = useAuthor();
  const [stats, setStats] = useState<WorkStatistics | null>(null);
  const [title, setTitle] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      getWorkStatistics(id).catch(() => null),
      getOwnedNovel(id).catch(() => null),
    ]).then(([statsRes, novelRes]) => {
      if (!active) return;
      if (statsRes) setStats(statsRes);
      if (novelRes) setTitle(novelRes.title);
      else {
        const found = author.mine.find(
          (b) => b.id.toLowerCase() === id.toLowerCase(),
        );
        if (found) setTitle(found.title);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [id, author.mine]);

  const book = author.mine.find((b) => b.id.toLowerCase() === id.toLowerCase());

  if (loading) {
    return (
      <section className="studio-form">
        <p role="status">Loading statistics…</p>
      </section>
    );
  }

  if (!stats && !book) return <h1>Novel not found</h1>;

  const publishedCount = stats
    ? stats.publishedChapters
    : book
      ? publishedChapters(book).length
      : 0;
  const draftCount = stats
    ? stats.draftChapters
    : book
      ? book.chapters.filter((c) => c.state === "draft").length
      : 0;
  const pendingCount = book
    ? book.chapters.filter((c) => c.state === "pending").length
    : 0;
  const scheduledCount = stats
    ? stats.scheduledChapters
    : book
      ? book.chapters.filter((c) => c.state === "scheduled").length
      : 0;
  const charCount = stats
    ? (stats.manuscriptCharacters ?? 0)
    : book
      ? book.chapters.reduce((n, c) => n + c.body.length, 0)
      : 0;

  return (
    <section className="studio-form">
      <h1>Novel statistics</h1>
      <h2>{title || book?.title || "Untitled draft"}</h2>
      <dl className="studio-statistics">
        <div>
          <dt>Published chapters</dt>
          <dd>{publishedCount}</dd>
        </div>
        <div>
          <dt>Draft chapters</dt>
          <dd>{draftCount}</dd>
        </div>
        <div>
          <dt>Pending review</dt>
          <dd>{pendingCount}</dd>
        </div>
        <div>
          <dt>Scheduled chapters</dt>
          <dd>{scheduledCount}</dd>
        </div>
        <div>
          <dt>Total chapter characters</dt>
          <dd>{charCount.toLocaleString()}</dd>
        </div>
      </dl>
      <p className="muted">
        These counts reflect your persisted manuscript statistics on the server.
      </p>
      <Link className="inline-link" href={`/author/works/${id}`}>
        Manage novel
      </Link>
      <Link className="inline-link" href="/author">
        My novels
      </Link>
    </section>
  );
}
