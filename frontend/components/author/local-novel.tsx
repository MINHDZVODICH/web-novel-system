"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { accountId, localUsername, useLocalAccount } from "@/lib/local-account";
import { type ReaderChapter } from "@/lib/public-data";
import { ReaderView } from "../public/reader";
import { BookDetails } from "../public/book-detail";
import { LocalPostRoute } from "../member/posts";
import {
  asBook,
  isPublic,
  publishedChapters,
  useAuthor,
} from "./author-store";

export function LocalNovel({
  id,
  number,
  tab,
  reviewId,
}: {
  id: string;
  number?: string;
  tab?: string;
  reviewId?: string;
}) {
  const author = useAuthor(),
    { user, ready } = useLocalAccount();
  if (!author.ready || !ready)
    return (
      <main className="main" id="main-content">
        <p role="status">Loading local novel…</p>
      </main>
    );
  const manuscript = author.data.books.find((b) => b.id === id),
    owner = !!manuscript && !!user && manuscript.owner === accountId(user);
  if (!manuscript || (!owner && !isPublic(manuscript)))
    return (
      <main className="main missing-chapter" id="main-content">
        <h1>Novel unavailable</h1>
        <p>This novel is hidden or has no published chapters.</p>
        <Link className="button secondary" href="/novels">
          Browse novels
        </Link>
      </main>
    );
  const published = publishedChapters(manuscript),
    chapters = published;
  const book = asBook(manuscript),
    path = "/novels/" + id;
  if (number !== undefined) {
    const chapter = /^\d+$/.test(number)
      ? chapters.find((c) => c.number === Number(number))
      : null;
    if (!chapter)
      return (
        <main className="main" id="main-content">
          <h1>Chapter unavailable</h1>
          <Link className="button secondary" href={path}>
            Back to novel
          </Link>
        </main>
      );
    const index = chapters.findIndex((c) => c.id === chapter.id);
    const content: ReaderChapter = {
      medium: "novel",
      slug: id,
      seriesTitle: book.title,
      title:
        chapter.title +
        (chapter.state !== "published" ? " · Owner preview" : ""),
      number: chapter.number,
      prev: chapters[index - 1]?.number ?? null,
      next: chapters[index + 1]?.number ?? null,
      latest: chapters.at(-1)?.number || 1,
      pages: [],
      pageCount: 0,
      preview: false,
      referenceLayout: true,
      paragraphs: chapter.body.split(/\n+/).filter(Boolean),
      comments: [],
    };
    return (
      <ReaderView
        key={id + ":" + number}
        chapter={content}
        book={book}
        chapterChoices={chapters.map((c) => ({
          number: c.number,
          title: c.title + (c.state !== "published" ? " · " + c.state : ""),
          created: c.updated,
          age: "",
        }))}
      />
    );
  }
  if (reviewId)
    return (
      <LocalPostRoute
        id={reviewId.replace(/^local-/, "")}
        expectedScope={path}
      />
    );
  const detail = {
    ...book,
    chapterCount: chapters.length,
    banner: "",
    description: manuscript.description,
    genres: manuscript.genres.map((slug) => ({
      slug,
      name:
        author.taxonomies.find((g) => g.kind === "genre" && g.slug === slug)
          ?.name || slug,
    })),
    authors: [],
    tags: [],
    altTitles: [],
    ratingCount: 0,
    chapters: chapters.map((c) => ({
      number: c.number,
      title: c.title,
      created: c.updated,
    })),
    reviews: [],
    comments: [],
  };
  return (
    <main id="main-content" className="main detail-page">
      {owner && (
        <p className="local-novel-note">
          <Link href="/author">My novels</Link><ChevronRight size={15} aria-hidden="true" /><Link href={`/author/works/${id}`}>Manage novel</Link>
        </p>
      )}
      <BookDetails
        book={book}
        detail={detail}
        initialTab={tab}
        localInfo={{
          author: localUsername(manuscript.owner, manuscript.author),
          warning: manuscript.warning,
        }}
      />
    </main>
  );
}
