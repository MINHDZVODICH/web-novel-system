"use client";

import Link from "next/link";
import { ArrowDown, ArrowUp, Plus, Search, Upload } from "lucide-react";
import { chapterTitle } from "@/lib/chapter-label";
import type { Manuscript } from "./author-store";
import { RelativeTime } from "./studio";

const MAX_PUBLICATION_BATCH = 200;

export function ManageChaptersTab({
  book,
  error,
  busy,
  importing,
  uploadChapters,
  chapterFilter,
  setChapterFilter,
  chapterSearch,
  setChapterSearch,
  searchOpen,
  setSearchOpen,
  ascending,
  setAscending,
  selectedChapters,
  setSelectedChapters,
  scheduleSelected,
  setScheduleSelected,
  publicationTime,
  setPublicationTime,
  acceptGuidelines,
  setAcceptGuidelines,
  visibleChapters,
  run,
  publishSelected,
}: {
  book: Manuscript;
  error: string;
  busy: boolean;
  importing: boolean;
  uploadChapters: (file: File) => Promise<void>;
  chapterFilter: "draft" | "published" | null;
  setChapterFilter: (filter: "draft" | "published" | null) => void;
  chapterSearch: string;
  setChapterSearch: (search: string) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  ascending: boolean;
  setAscending: (asc: boolean) => void;
  selectedChapters: string[];
  setSelectedChapters: React.Dispatch<React.SetStateAction<string[]>>;
  scheduleSelected: boolean;
  setScheduleSelected: (s: boolean) => void;
  publicationTime: string;
  setPublicationTime: (t: string) => void;
  acceptGuidelines: boolean;
  setAcceptGuidelines: (a: boolean) => void;
  visibleChapters: Manuscript["chapters"];
  run: (task: () => unknown | Promise<unknown>) => Promise<void>;
  publishSelected: (schedule: boolean) => void;
}) {
  const selectedIds = new Set(selectedChapters);
  const visibleIds = visibleChapters.map((chapter) => chapter.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
  const exceedsPublicationLimit = selectedIds.size > MAX_PUBLICATION_BATCH;

  function toggleVisibleSelection() {
    setSelectedChapters((previous) => {
      if (!allVisibleSelected) return [...new Set([...previous, ...visibleIds])];
      const visible = new Set(visibleIds);
      return previous.filter((id) => !visible.has(id));
    });
  }

  return (
    <section className="studio-form">
      <div className="studio-section-title">
        <h2>Chapters</h2>
        {book.status !== "completed" && (
          <div className="studio-actions">
            <span className="studio-upload-help">
              <label className="button secondary studio-file-button">
                <Upload size={16} />
                {importing ? "Importing…" : "Import chapters"}
                <input
                  type="file"
                  aria-label="Upload chapter ZIP"
                  aria-describedby="chapter-upload-help"
                  accept=".zip,application/zip"
                  disabled={busy || importing}
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (file) void uploadChapters(file);
                  }}
                />
              </label>
              <span id="chapter-upload-help" role="tooltip">
                Choose a ZIP up to 10 MB. Name each file like 1-Chapter title.docx,
                .txt or .md. Files are sorted by number and added as drafts
                after your existing chapters.
              </span>
            </span>
            <Link
              className="button primary"
              href={`/author/works/${book.id}/write`}
            >
              <Plus size={17} />
              New chapter
            </Link>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="studio-error">
          {error}
        </p>
      )}
      <div className="studio-chapter-controls">
        <div className="studio-chapter-left">
          <div className="studio-chapter-filters">
            <button
              type="button"
              aria-pressed={chapterFilter === null}
              onClick={() => setChapterFilter(null)}
            >
              All
            </button>
            {(["draft", "published"] as const).map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={chapterFilter === value}
                onClick={() => setChapterFilter(value)}
              >
                {value === "draft" ? "Draft" : "Published"}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="button secondary studio-select-all"
            disabled={busy || importing || !visibleIds.length}
            onClick={toggleVisibleSelection}
          >
            {allVisibleSelected ? "Deselect all" : "Select all"}
          </button>
        </div>
        <div className="studio-chapter-tools">
          {searchOpen && (
            <input
              type="search"
              aria-label="Search chapters"
              placeholder="Search chapters"
              value={chapterSearch}
              onChange={(e) => setChapterSearch(e.target.value)}
            />
          )}
          <button
            type="button"
            className="icon-button"
            aria-label="Search chapters"
            aria-expanded={searchOpen}
            onClick={() => {
              setSearchOpen(!searchOpen);
              if (searchOpen) setChapterSearch("");
            }}
          >
            <Search size={18} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Sort chapters ascending"
            aria-pressed={ascending}
            onClick={() => setAscending(true)}
          >
            <ArrowUp size={18} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Sort chapters descending"
            aria-pressed={!ascending}
            onClick={() => setAscending(false)}
          >
            <ArrowDown size={18} />
          </button>
        </div>
      </div>
      {selectedChapters.length > 0 && (
        <div className="studio-bulk-publish">
          <p>{selectedChapters.length} selected</p>
          {exceedsPublicationLimit && (
            <small className="muted">Select up to {MAX_PUBLICATION_BATCH} chapters per publication.</small>
          )}
          <label className="studio-checkbox">
            <input
              type="checkbox"
              checked={scheduleSelected}
              onChange={(e) => setScheduleSelected(e.target.checked)}
            />
            <span>Publication time (optional)</span>
          </label>
          {scheduleSelected && (
            <label>
              Publication time
              <input
                type="datetime-local"
                aria-label="Publication time"
                value={publicationTime}
                onChange={(e) => setPublicationTime(e.target.value)}
              />
            </label>
          )}
          <label className="studio-checkbox">
            <input
              type="checkbox"
              checked={acceptGuidelines}
              onChange={(e) => setAcceptGuidelines(e.target.checked)}
            />
            <span>
              I have read the content guidelines and have the right to publish
              these chapters.
            </span>
          </label>
          <div className="studio-actions">
            <button
              type="button"
              className="button primary"
              disabled={busy || !acceptGuidelines || exceedsPublicationLimit}
              onClick={() => void run(() => publishSelected(scheduleSelected))}
            >
              {scheduleSelected ? "Publish later" : "Publish now"}
            </button>
          </div>
        </div>
      )}
      {book.status === "completed" && (
        <p className="muted">
          This novel is completed. You can edit published chapters. Change its
          status to Ongoing to add a new chapter.
        </p>
      )}
      {visibleChapters.length ? (
        <div className="studio-chapter-list">
          {visibleChapters.map((c) => (
            <article className="studio-chapter-row" key={c.id}>
              <label className="studio-chapter-select">
                <input
                  type="checkbox"
                  aria-label={`Select chapter ${c.number}`}
                  checked={selectedIds.has(c.id)}
                  onChange={(e) =>
                    setSelectedChapters((previous) =>
                      e.target.checked
                        ? [...previous, c.id]
                        : previous.filter((id) => id !== c.id),
                    )
                  }
                />
              </label>
              <div>
                <Link href={`/author/works/${book.id}/write/${c.id}`}>
                  {chapterTitle(c.number, c.title || "Untitled chapter")}
                </Link>
                <small className="studio-chapter-updated">
                  Updated <RelativeTime value={c.updated} />
                </small>
              </div>
              <div className="studio-chapter-state">
                <span className={`studio-status state-${c.state}`}>
                  {c.state === "pending" ? "Pending review" : c.state}
                </span>
              </div>
              <div className="studio-chapter-action">
                <Link
                  className="button secondary"
                  href={`/author/works/${book.id}/write/${c.id}`}
                >
                  {c.state === "draft" ? "Continue draft" : "Edit"}
                </Link>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p>
          {book.chapters.length
            ? "No chapters match your filters."
            : "No chapters yet. Write the first chapter to start your story."}
        </p>
      )}
      {book.chapters.some((c) => c.state === "scheduled") && (
        <p className="studio-local-note muted">
          {book.chapters.some(
            (c) => c.state === "scheduled" && !c.scheduledVersion,
          ) && (
            <>
              Older schedules require cancellation and rescheduling to enable
              automatic local publication.{" "}
            </>
          )}
          Newly queued chapters publish while this app is open, or catch up when
          you reopen it. Publishing while the browser is closed requires a server
          scheduler.
        </p>
      )}
    </section>
  );
}
