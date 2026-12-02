import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight, List } from "lucide-react";
import { READER_SHORTCUTS } from "@/lib/hci-tokens";
import type { ReaderChapter } from "@/lib/public-data";

export function ChapterNav({
  chapter,
  path,
  onPicker,
}: {
  chapter: ReaderChapter;
  path: string;
  onPicker: () => void;
}) {
  return (
    <nav className="chapter-nav" aria-label="Chapter navigation">
      {chapter.prev != null ? (
        <Link
          aria-label="Previous"
          aria-keyshortcuts={READER_SHORTCUTS[0].key}
          href={path + "/" + chapter.prev}
        >
          <ChevronLeft size={17} />
          <span className="chapter-nav-label">Previous</span>
        </Link>
      ) : (
        <span aria-disabled="true">
          <ChevronLeft size={17} />
          <span className="chapter-nav-label">Previous</span>
        </span>
      )}
      <button className="button secondary" onClick={onPicker}>
        <List size={16} />
        <span>Chapter {chapter.number}</span>
        <ChevronDown size={16} />
      </button>
      {chapter.next != null ? (
        <Link
          aria-label="Next"
          aria-keyshortcuts={READER_SHORTCUTS[1].key}
          href={path + "/" + chapter.next}
        >
          <span className="chapter-nav-label">Next</span>
          <ChevronRight size={17} />
        </Link>
      ) : (
        <span aria-disabled="true">
          <span className="chapter-nav-label">Next</span>
          <ChevronRight size={17} />
        </span>
      )}
    </nav>
  );
}
