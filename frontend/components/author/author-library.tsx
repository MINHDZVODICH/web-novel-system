"use client";

import Link from "next/link";
import { useState, useEffect, useRef } from "react";
import {
  BookOpen,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { Dialog } from "../dialog";
import { useLocalRatings } from "@/lib/local-ratings";
import { useLocalAccount } from "@/lib/local-account";
import {
  publishedChapters,
  useAuthor,
  type Manuscript,
} from "./author-store";
import { Status, useAuthorTask } from "./studio";
import { RelativeTime } from "./relative-time";
import { deleteSelectedWorks } from "@/features/author/api";

function NovelCover({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  return src && !failed ? (
    <img src={src} alt="" onError={() => setFailed(true)} />
  ) : (
    <span className="studio-cover-placeholder">
      <BookOpen size={22} />
    </span>
  );
}

export function AuthorLibrary() {
  const author = useAuthor(),
    { user } = useLocalAccount();
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState("all"),
    [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]),
    [deleting, setDeleting] = useState(false),
    [deleteError, setDeleteError] = useState("");
  const { busy, run } = useAuthorTask();
  const ratings = useLocalRatings();
  const beforeSearch = useRef(1);

  useEffect(() => {
    setSelected((previous) => {
      const next = previous.filter((id) =>
        author.data.books.some((b) => b.id === id),
      );
      return next.length === previous.length ? previous : next;
    });
  }, [author.data.books]);

  const selectedBooks = author.mine.filter((b) => selected.includes(b.id));
  const totalNovels = author.pagination.total;
  const sorted = [...author.mine].sort((a, b) => {
    const aCount = a.chapters.length ? publishedChapters(a).length : (a.publishedChapterCount ?? 0);
    const bCount = b.chapters.length ? publishedChapters(b).length : (b.publishedChapterCount ?? 0);
    const aDraft = !aCount;
    const bDraft = !bCount;
    if (aDraft !== bDraft) return aDraft ? -1 : 1;
    if (aDraft) {
      const created = Date.parse(b.created) - Date.parse(a.created);
      if (created) return created;
    }
    return (
      a.title.localeCompare(b.title, "en", {
        sensitivity: "base",
        numeric: true,
      }) || a.id.localeCompare(b.id)
    );
  });

  const filtered = sorted.filter(
    (b) =>
      b.title.toLowerCase().includes(query.trim().toLowerCase()) &&
      (filter === "all" ||
        (filter === "hidden" || filter === "public"
          ? b.visibility === filter
          : b.status === filter)),
  );
  const unselected = filtered.filter((b) => !selected.includes(b.id));
  const pages = Math.max(1, Math.ceil(unselected.length / 20));
  const currentPage = Math.min(page, pages);
  const books = query.trim()
    ? filtered.slice(0, 20)
    : [
        ...sorted.filter((b) => selected.includes(b.id)),
        ...unselected.slice((currentPage - 1) * 20, currentPage * 20),
      ];

  function toggle(id: string) {
    setSelected((ids) =>
      ids.includes(id) ? ids.filter((v) => v !== id) : [...ids, id],
    );
    if (query.trim()) {
      setQuery("");
      setPage(beforeSearch.current);
    }
  }

  async function removeSelected() {
    setDeleteError("");
    const ids = [...selected];
    if (!ids.length) return;
    try {
      const items = ids.map((workId) => {
        const b = author.mine.find((x) => x.id === workId);
        return {
          workId,
          confirmationTitle: b?.title || "",
          expectedVersion: b?.version || 1,
        };
      });
      const key = crypto.randomUUID();
      await deleteSelectedWorks(items, key);
      setSelected([]);
      setDeleting(false);
      setFlash("Selected novels deleted successfully.");
      await author.refresh();
    } catch (e) {
      setDeleteError(
        (e as Error).message ||
          "Could not delete the selected novels. Your selection is preserved; check the message and try again.",
      );
    }
  }

  const [flash, setFlash] = useState("");
  const [flashWork, setFlashWork] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setFlashWork(params.get("work") || "");
    const code = params.get("notice");
    setFlash(
      code === "created"
        ? "Novel created successfully. Add your first chapter from Manage novel."
        : code === "deleted"
          ? "Novel deleted successfully."
          : code === "status"
            ? "Publication status updated successfully."
            : code === "hidden"
              ? "Visibility updated successfully."
              : "",
    );
  }, []);

  return (
    <>
      <div className="studio-heading">
        <div>
          <h1>My novels</h1>
        </div>
        <Link className="button primary" href="/author/new">
          <Plus size={17} />
          Create novel
        </Link>
      </div>
      {flash && (
        <div role="status" className="studio-success">
          <p>{flash}</p>
          {author.mine.some((b) => b.id === flashWork) && (
            <Link
              className="inline-link"
              href={`/author/works/${flashWork}`}
            >
              Open novel
            </Link>
          )}
        </div>
      )}
      <div className="studio-tabs">
        <span>{totalNovels} {totalNovels === 1 ? "novel" : "novels"}</span>
      </div>
      <div className="studio-toolbar">
        <label className="studio-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search your novels"
            placeholder="Search your novels…"
            value={query}
            onChange={(e) => {
              if (!query) beforeSearch.current = page;
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <select
          aria-label="Filter novels by status"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All novels</option>
          <option value="draft">Drafts</option>
          <option value="releasing">Ongoing</option>
          <option value="hiatus">On hiatus</option>
          <option value="completed">Completed</option>
          <option value="public">Public</option>
          <option value="hidden">Hidden</option>
        </select>
      </div>
      {!!selected.length && (
        <div
          className="studio-selection-bar"
          role="region"
          aria-label="Selected novels"
        >
          <span>{selected.length} selected</span>
          <button className="text-button" onClick={() => setSelected([])}>
            Clear selection
          </button>
          <button
            className="button studio-danger"
            onClick={() => {
              setDeleteError("");
              setDeleting(true);
            }}
          >
            <Trash2 size={16} />
            Delete selected novels ({selected.length})
          </button>
        </div>
      )}
      {!author.mine.length ? (
        <section className="studio-empty">
          <BookOpen size={35} />
          <h2>Your first chapter starts here.</h2>
          <p>Create a novel to start writing.</p>
          <div className="studio-actions">
            <Link className="button primary" href="/author/new">
              Create your first novel
            </Link>
          </div>
        </section>
      ) : !books.length ? (
        <div className="studio-empty">
          <h2>No matching novels</h2>
          <p>Try another title or change the status filter.</p>
        </div>
      ) : (
        <div className="studio-directory" role="table" aria-label="My novels">
          <div className="studio-directory-head" role="row">
            <span role="columnheader" aria-label="Select novels" />
            <span role="columnheader">Novel</span>
            <span role="columnheader">Chapters</span>
            <span role="columnheader">Updated</span>
            <span role="columnheader">Rating</span>
            <span role="columnheader">Status</span>
            <span role="columnheader">Action</span>
          </div>
          {books.map((b) => {
            const score = ratings["novel:" + b.id];
            const count = b.chapters.length ? b.chapters.length : (b.publishedChapterCount ?? 0);
            return (
              <article
                key={b.id}
                role="row"
                className="studio-directory-row"
                data-selected={selected.includes(b.id)}
              >
                <label role="cell" className="studio-row-check">
                  <input
                    type="checkbox"
                    aria-label={`Select ${b.title || "Untitled draft"}`}
                    checked={selected.includes(b.id)}
                    onChange={() => toggle(b.id)}
                  />
                </label>
                <div role="cell" className="studio-directory-title">
                  <Link
                    href={`/author/works/${b.id}`}
                    className="studio-row-thumb"
                    tabIndex={-1}
                    aria-hidden="true"
                  >
                    <NovelCover key={b.cover} src={b.cover} />
                  </Link>
                  <div>
                    <Link href={`/author/works/${b.id}`}>
                      {b.title || "Untitled draft"}
                    </Link>
                    <small>
                      {b.visibility === "private"
                        ? "Private"
                        : b.visibility === "public"
                          ? "Public"
                          : "Hidden"}
                      {b.locked ? " · Locked for review" : ""}
                    </small>
                    {b.duplicateTitle && <small>Duplicate title</small>}
                    {b.creationComplete === false && (
                      <Link
                        className="inline-link"
                        href={"/author/new?draft=" + b.id}
                      >
                        Continue setup
                      </Link>
                    )}
                  </div>
                </div>
                <div
                  role="cell"
                  className="studio-row-chapters"
                  data-label="Chapters"
                >
                  {count} {count === 1 ? "chapter" : "chapters"}
                </div>
                <div
                  role="cell"
                  className="studio-row-updated"
                  data-label="Updated"
                >
                  <RelativeTime value={b.updated} />
                </div>
                <div
                  role="cell"
                  className="studio-row-rating"
                  data-label="Rating"
                >
                  <span
                    title={
                      score
                        ? `${score.count} local reader rating${score.count === 1 ? "" : "s"}`
                        : "No reader ratings"
                    }
                  >
                    {score ? score.average.toFixed(1) : "—"}
                  </span>
                </div>
                <div role="cell" className="studio-row-status">
                  <Status book={b} />
                </div>
                <div role="cell" className="studio-row-manage">
                  <Link
                    className="button secondary"
                    href={`/author/works/${b.id}`}
                  >
                    Manage novel
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {!query && (pages > 1 || author.pagination.hasNext || author.pagination.page > 1) && (
        <nav className="studio-actions" aria-label="Novel pages">
          <button
            className="button secondary"
            disabled={currentPage <= 1 && author.pagination.page <= 1}
            onClick={() => {
              if (currentPage > 1) setPage(currentPage - 1);
              else if (author.pagination.page > 1) {
                author.pagination.setPage(author.pagination.page - 1);
                setPage(1);
              }
            }}
          >
            Previous
          </button>
          <span>
            {author.pagination.total > author.pagination.limit
              ? `Batch ${author.pagination.page} · Page ${currentPage} of ${pages} (${author.pagination.total} total)`
              : `Page ${currentPage} of ${pages}`}
          </span>
          <button
            className="button secondary"
            disabled={currentPage >= pages && !author.pagination.hasNext}
            onClick={() => {
              if (currentPage < pages) setPage(currentPage + 1);
              else if (author.pagination.hasNext) {
                author.pagination.setPage(author.pagination.page + 1);
                setPage(1);
              }
            }}
          >
            Next
          </button>
        </nav>
      )}
      <Dialog
        open={deleting}
        onClose={() => {
          if (!busy) setDeleting(false);
        }}
        title="Delete selected novels"
        className="studio-dialog"
      >
        {deleting && (
          <>
            <h2>Delete {selectedBooks.length} selected novels?</h2>
            <p>
              This permanently deletes these novels and all their chapters. This
              cannot be undone.
            </p>
            <ul>
              {selectedBooks.map((b) => (
                <li key={b.id}>{b.title || "Untitled draft"}</li>
              ))}
            </ul>
            {deleteError && (
              <p role="alert" className="studio-error">
                {deleteError}
              </p>
            )}
            <div className="studio-actions">
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => setDeleting(false)}
              >
                Cancel
              </button>
              <button
                className="button studio-danger"
                disabled={busy}
                onClick={() => void run(removeSelected)}
              >
                {busy
                  ? "Deleting…"
                  : `Delete selected novels (${selectedBooks.length})`}
              </button>
            </div>
          </>
        )}
      </Dialog>
    </>
  );
}
