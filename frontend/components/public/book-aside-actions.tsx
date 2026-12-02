"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { BookOpen, Bookmark, Check, ChevronDown, Eraser } from "lucide-react";
import type { Book } from "@/lib/public-data";
import { BookmarkMenu, RateBook, AddToList } from "../member/library";
import { WorkLibraryActions } from "./work-library-actions";
import type { useLocalAccount } from "@/lib/local-account";

export function BookAsideActions({
  book,
  sourceChapters,
  path,
  user,
  saved,
  toggleBookmark,
  bookKeyStr,
  allRead,
  read,
  chapters,
  clearHistory,
  clearButtonRef,
  lastReadChapter,
  onMutated,
  previewOnly = false,
}: {
  book: Book;
  sourceChapters: Array<{ number: number; title: string }>;
  path: string;
  user: ReturnType<typeof useLocalAccount>["user"];
  saved: boolean;
  toggleBookmark: (key: string) => void;
  bookKeyStr: string;
  allRead: boolean;
  read: { ids: string[]; replace: (ids: string[]) => void };
  chapters: Array<{ number: number }>;
  clearHistory: () => void;
  clearButtonRef: React.RefObject<HTMLButtonElement | null>;
  lastReadChapter?: number;
  onMutated?: () => void;
  previewOnly?: boolean;
}) {
  const [failedCover, setFailedCover] = useState("");
  const firstChapterNumber = sourceChapters.length
    ? Math.min(...sourceChapters.map((c) => c.number))
    : undefined;
  const targetChapter = sourceChapters.length
    ? (lastReadChapter !== undefined
        ? sourceChapters.find((c) => c.number === lastReadChapter)
        : undefined) ??
      sourceChapters.find((c) => c.number === firstChapterNumber) ??
      sourceChapters[0]
    : undefined;
  return (
    <aside>
      {book.image && (!previewOnly || failedCover !== book.image) ? (
        <Image
          className="detail-cover"
          src={book.image}
          alt={book.title}
          width={400}
          height={600}
          preload
          onError={previewOnly ? () => setFailedCover(book.image) : undefined}
        />
      ) : (
        <div className={previewOnly ? "detail-cover detail-cover-placeholder" : "studio-cover-placeholder"}>
          No cover yet
        </div>
      )}
      {!previewOnly && <div className="detail-actions">
        {targetChapter ? (
          <Link
            className="button primary start-reading-action"
            href={`${path}/${targetChapter.number}`}
          >
            <span>{targetChapter.title || "Start reading"}</span>
            <BookOpen size={16} />
          </Link>
        ) : (
          <button className="button primary" disabled>
            No published chapters
          </button>
        )}
        {book.workId ? <WorkLibraryActions key={book.workId} workId={book.workId} onMutated={onMutated} /> : user ? (
          <BookmarkMenu book={book} />
        ) : (
          <button
            className="button secondary"
            aria-pressed={saved}
            onClick={() => toggleBookmark(bookKeyStr)}
          >
            <span className="detail-action-label">
              <Bookmark size={16} fill={saved ? "currentColor" : "none"} />
              {saved ? "Bookmarked" : "Bookmark"}
            </span>
            <ChevronDown size={16} />
          </button>
        )}
        {!book.workId && <RateBook book={book} />}
        <AddToList book={book} />
        <button
          className="button secondary"
          disabled={!chapters.length}
          aria-pressed={allRead}
          onClick={() =>
            read.replace(
              allRead
                ? []
                : chapters.map((chapter) => String(chapter.number)),
            )
          }
        >
          {allRead ? "Marked as read" : "Mark as read"}
          <Check size={16} />
        </button>
        {book.workId && user ? <Link className="button secondary" href="/continue-reading">Reading history</Link> : <button
          ref={clearButtonRef}
          className="button clear-history"
          onClick={clearHistory}
        >
          Clear history
          <Eraser size={16} />
        </button>}
      </div>}
    </aside>
  );
}
