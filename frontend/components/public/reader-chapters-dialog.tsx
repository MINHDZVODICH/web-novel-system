import Link from "next/link";
import { Check, Search } from "lucide-react";
import { Dialog } from "../dialog";
import { chapterTitle } from "@/lib/chapter-label";
import type { ReaderChapter } from "@/lib/public-data";

export type ChapterChoice = {
  number: number;
  title: string;
  created: string;
  age: string;
};

export function ReaderChaptersDialog({
  open,
  onClose,
  chapter,
  choices,
  chapterQuery,
  setChapterQuery,
  path,
  isNovel,
  previewOnly = false,
  read,
}: {
  open: boolean;
  onClose: () => void;
  chapter: ReaderChapter;
  choices: ChapterChoice[];
  chapterQuery: string;
  setChapterQuery: (query: string) => void;
  path: string;
  isNovel: boolean;
  previewOnly?: boolean;
  read: { ids: string[]; toggle: (id: string) => void };
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Chapters"
      className="reader-chapter-dialog"
    >
      <h2>Chapters ({choices.length})</h2>
      <label className="reader-chapter-search">
        <Search size={16} aria-hidden="true" />
        <input
          type="search"
          aria-label="Find chapter"
          placeholder="Search chapters..."
          value={chapterQuery}
          onChange={(event) => setChapterQuery(event.target.value)}
        />
      </label>
      <div className="reader-chapter-choices">
        {choices
          .filter(
            (c) =>
              !chapterQuery ||
              (c.title + " " + c.number)
                .toLowerCase()
                .includes(chapterQuery.toLowerCase()),
          )
          .map((c) => (
            <div
              key={c.number}
              className={`reader-chapter-row ${c.number === chapter.number ? "active" : ""}`}
            >
              <Link
                href={previewOnly ? "#main-content" : path + "/" + c.number}
                onClick={onClose}
                className="chapter-choice"
              >
                {!isNovel && <span className="reader-chapter-number">{c.number}</span>}
                <span className="reader-chapter-name" title={c.title}>
                  {isNovel ? chapterTitle(c.number, c.title) : c.title}
                </span>
                {c.age && <time dateTime={c.created}>{c.age}</time>}
              </Link>
              <button
                className="mark-read"
                aria-label={`${read.ids.includes(String(c.number)) ? "Mark unread" : "Mark read"} chapter ${c.number}`}
                aria-pressed={read.ids.includes(String(c.number))}
                disabled={previewOnly}
                onClick={() => {
                  if (!previewOnly) read.toggle(String(c.number));
                }}
              >
                {read.ids.includes(String(c.number)) && <Check size={13} />}
              </button>
            </div>
          ))}
      </div>
    </Dialog>
  );
}
