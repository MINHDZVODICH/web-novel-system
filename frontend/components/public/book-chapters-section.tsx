"use client";

import Link from "next/link";
import { Fragment, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, Search } from "lucide-react";

export type BookChapterItem = {
  number: number;
  title: string;
  created?: string;
  age?: string;
};

export function BookChaptersSection({
  chapters,
  path,
  read,
  readOnly = false,
}: {
  chapters: BookChapterItem[];
  path: string;
  read: { ids: string[]; toggle: (id: string) => void };
  readOnly?: boolean;
}) {
  const [ascending, setAscending] = useState(false),
    [showAll, setShowAll] = useState(false),
    [filter, setFilter] = useState("Overview"),
    [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchButton = useRef<HTMLButtonElement>(null);

  const sorted = [...chapters].sort((a, b) =>
    ascending ? a.number - b.number : b.number - a.number,
  );

  let visible = sorted.filter(
    (c) =>
      (!query ||
        (c.title + " " + c.number)
          .toLowerCase()
          .includes(query.toLowerCase())) &&
      (filter !== "Read" || read.ids.includes(String(c.number))) &&
      (filter !== "Unread" || !read.ids.includes(String(c.number))),
  );

  const previewSize = visible.length > 20 ? 10 : 5;
  const collapsed = filter === "Overview" && !showAll && !query && visible.length > previewSize * 2;
  if (collapsed)
    visible = [...visible.slice(0, previewSize), ...visible.slice(-previewSize)];

  return (
    <section className="chapters-section">
      <h2>Chapters</h2>
      <div className="chapter-toolbar">
        <div className="chapter-filters">
          {(readOnly ? ["Overview", "All"] : ["Overview", "All", "Read", "Unread"]).map((f) => (
            <button
              key={f}
              className={filter === f ? "active" : ""}
              onClick={() => setFilter(f)}
            >
              {f}
            </button>
          ))}
        </div>
        <div className="chapter-tools">
          <button
            ref={searchButton}
            className="icon-button chapter-search-toggle"
            aria-label="Search chapters"
            aria-expanded={searchOpen}
            aria-controls="chapter-search-field"
            onClick={() => {
              setSearchOpen(!searchOpen);
              if (searchOpen) setQuery("");
            }}
          >
            <Search size={17} />
          </button>
          <div className="chapter-order">
            <button
              className="icon-button"
              aria-label="Oldest first"
              aria-pressed={ascending}
              onClick={() => setAscending(true)}
            >
              <ArrowUp size={17} />
            </button>
            <button
              className="icon-button"
              aria-label="Newest first"
              aria-pressed={!ascending}
              onClick={() => setAscending(false)}
            >
              <ArrowDown size={17} />
            </button>
          </div>
        </div>
      </div>
      {searchOpen && (
        <label className="chapter-search" id="chapter-search-field">
          <Search size={16} aria-hidden="true" />
          <input
            autoFocus
            type="search"
            aria-label="Search chapters"
            placeholder="Find a chapter by number or title..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setSearchOpen(false);
                setQuery("");
                searchButton.current?.focus();
              }
            }}
          />
        </label>
      )}
      <div className="chapter-list">
        {visible.map((c, i) => (
          <Fragment key={c.number}>
            <div className="chapter-row">
              {readOnly ? (
                <span className="preview-chapter-title">{c.title}</span>
              ) : <Link href={path + "/" + c.number}>
                <span>{c.title}</span>
                <time className="chapter-date" dateTime={c.created}>
                  {c.age}
                </time>
              </Link>}
              {!readOnly && <button
                className="mark-read"
                aria-label={`${read.ids.includes(String(c.number)) ? "Mark unread" : "Mark read"} episode ${c.number}`}
                aria-pressed={read.ids.includes(String(c.number))}
                onClick={() => read.toggle(String(c.number))}
              >
                {read.ids.includes(String(c.number)) && <Check size={13} />}
              </button>}
            </div>
            {collapsed && i === previewSize - 1 && (
                <button
                  className="show-chapters"
                  onClick={() => setShowAll(true)}
                >
                  Show all chapters
                </button>
              )}
          </Fragment>
        ))}
      </div>
      {!visible.length && (
        <p className="empty-state">
          {readOnly && !chapters.length ? "No published chapters." : "No chapters in this view."}
        </p>
      )}
    </section>
  );
}
