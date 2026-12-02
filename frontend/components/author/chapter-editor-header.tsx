"use client";

import Link from "next/link";
import { ArrowLeft, Eye } from "lucide-react";
import type { Chapter, Manuscript } from "./author-store";

export function ChapterEditorHeader({
  book,
  chapter,
  current,
  dirty,
  notice,
  blocked,
  queued,
  onPreview,
}: {
  book: Manuscript;
  chapter: Chapter;
  current?: Chapter;
  dirty: boolean;
  notice: string;
  blocked: boolean;
  queued: boolean;
  onPreview: () => void;
}) {
  const timestamp = (value: string) => new Date(value).toLocaleString();

  return (
    <>
      <Link className="studio-back" href={`/author/works/${book.id}`}>
        <ArrowLeft size={15} />
        {book.title || "Untitled draft"}
      </Link>
      <div className="studio-heading">
        <div>
          <h1>{current ? "Edit chapter" : "Write chapter"}</h1>
          <p className="muted">
            {dirty
              ? "Unsaved changes"
              : chapter.state === "pending"
                ? "Pending review"
                : chapter.state}{" "}
            · {chapter.body.length.toLocaleString()} characters
          </p>
        </div>
        <button type="button" className="button secondary" onClick={onPreview}>
          <Eye size={16} />
          Preview
        </button>
      </div>
      <dl className="studio-chapter-times">
        <div>
          <dt>Last saved</dt>
          <dd>{current ? timestamp(current.updated) : "Not saved yet"}</dd>
        </div>
        <div>
          <dt>Last published</dt>
          <dd>
            {current?.publishedVersion || current?.publishedAt
              ? timestamp(
                  current?.publishedVersion?.publishedAt ||
                    current?.publishedAt ||
                    "",
                )
              : "Not published yet"}
          </dd>
        </div>
      </dl>
      {notice && (
        <div className="studio-success" role="status">
          <p>{notice}</p>
          {(current?.publishedVersion || current?.publishedAt) && (
            <Link
              className="inline-link"
              href={`/novels/${book.id}/${current.publishedVersion?.number ?? current.number}`}
            >
              Read published chapter
            </Link>
          )}
        </div>
      )}
      {blocked && (
        <p className="studio-warning">
          {book.status === "completed"
            ? "This novel is completed. You can edit its published chapters, or reopen it as Ongoing to add chapters."
            : "This novel has reached 200 chapters."}
        </p>
      )}
      {current?.state === "scheduled" && !queued && (
        <p className="studio-warning">
          This older schedule does not publish automatically. Cancel it and
          choose Publish later to queue the current version.
        </p>
      )}
    </>
  );
}
