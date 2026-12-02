import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { bookPath, type Medium } from "@/lib/public-data";
import { ReaderView } from "./reader";
import {
  fetchPublicWork,
  fetchPublicChapters,
  publicWorkToBook,
  publicChapterToReaderChapter,
  type PublicWork,
  type PublicChapterRead,
} from "@/features/catalog/public-catalog-adapter";
import { fetchReadingChapterByNumber } from "@/features/reading/public-reading-adapter";

export async function ReaderPage({
  medium,
  slug,
  number,
  fallback,
}: {
  medium: Medium;
  slug: string;
  number: string;
  fallback?: ReactNode;
}) {
  if (!/^\d+(?:\.\d+)?$/.test(number) || !Number.isFinite(Number(number))) {
    notFound();
  }

  let work: PublicWork | null = null;
  let workError = "";
  try {
    work = await fetchPublicWork(medium, slug);
  } catch (err: any) {
    workError = err?.message || "Catalog service is currently unavailable.";
  }

  if (!work && fallback) return fallback;

  if (workError) {
    return (
      <main className="main missing-chapter" id="main-content">
        <div className="empty-panel" role="alert">
          <h1>Unable to load chapter</h1>
          <p>{workError}</p>
        </div>
      </main>
    );
  }

  if (!work) {
    notFound();
  }

  const chapterNumber = Number(number);
  let chapterRead: PublicChapterRead | null = null;
  let chapterError = "";
  try {
    chapterRead = await fetchReadingChapterByNumber(work.id, chapterNumber);
  } catch (err: any) {
    if (err?.status === 404 || err?.code === "CHAPTER_404") {
      chapterRead = null;
    } else {
      chapterError = err?.message || "Reading service is currently unavailable.";
    }
  }

  const book = publicWorkToBook(work);

  if (chapterError) {
    return (
      <main className="main missing-chapter" id="main-content">
        <div className="empty-panel" role="alert">
          <h1>Unable to load chapter</h1>
          <p>{chapterError}</p>
          <Link href={bookPath(book)} className="button primary">
            Back to {book.title}
          </Link>
        </div>
      </main>
    );
  }

  if (!chapterRead) {
    return (
      <main className="main missing-chapter" id="main-content">
        <h1>Chapter not included</h1>
        <p>
          This chapter has not been included in the catalog or is not
          published.
        </p>
        <Link href={bookPath(book)} className="button primary">
          Back to {book.title}
        </Link>
      </main>
    );
  }

  const chapters = await fetchPublicChapters(work.id).catch(() => []);

  const chapter = publicChapterToReaderChapter(
    work,
    chapterRead,
    chapters,
  );
  const chapterChoices = chapters.map((c) => ({
    number: c.number,
    title: c.title,
    created: c.publishedAt,
    age: new Date(c.publishedAt).toLocaleDateString("en-GB", { timeZone: "UTC" }),
  }));

  return (
    <ReaderView
      key={medium + slug + number}
      chapter={medium === "novel" ? { ...chapter, referenceLayout: true } : chapter}
      book={book}
      chapterChoices={chapterChoices}
    />
  );
}
