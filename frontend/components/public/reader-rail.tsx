import Link from "next/link";
import {
  BookOpen,
  Headphones,
  Home,
  Info,
  Maximize,
  MessageSquare,
  Play,
  Settings,
  SlidersHorizontal,
  Square,
} from "lucide-react";
import type { ReaderChapter } from "@/lib/public-data";

export function ReaderRail({
  chapter,
  backHref,
  path,
  isNovel,
  speaking,
  speak,
  openComments,
  onOpenSettings,
  setNotice,
  previewOnly = false,
}: {
  chapter: ReaderChapter;
  backHref?: string;
  path: string;
  isNovel: boolean;
  speaking: boolean;
  speak: () => void;
  openComments: () => void;
  onOpenSettings: () => void;
  setNotice: (msg: string) => void;
  previewOnly?: boolean;
}) {
  return (
    <nav className="reader-rail" aria-label="Reader">
      <button
        aria-label="Settings"
        title="Settings"
        onClick={onOpenSettings}
      >
        {chapter.referenceLayout ? (
          <SlidersHorizontal size={20} />
        ) : (
          <Settings size={20} />
        )}
      </button>
      <button
        aria-label="Fullscreen"
        title="Fullscreen"
        onClick={async () => {
          try {
            if (document.fullscreenElement) await document.exitFullscreen();
            else await document.documentElement.requestFullscreen();
          } catch {
            setNotice("Fullscreen is unavailable in this browser.");
          }
        }}
      >
        <Maximize size={20} />
      </button>
      <Link
        aria-label="Series details"
        title="Series details"
        href={backHref || path}
      >
        {chapter.referenceLayout ? (
          <Info size={20} />
        ) : (
          <BookOpen size={20} />
        )}
      </Link>
      <Link aria-label="Home" title="Home" href="/">
        <Home size={20} />
      </Link>
      {isNovel && (
        <button
          aria-label={speaking ? "Stop listening" : "Listen"}
          title="Listen"
          onClick={speak}
        >
          {speaking ? (
            <Square size={19} />
          ) : chapter.referenceLayout ? (
            <Headphones size={19} />
          ) : (
            <Play size={19} />
          )}
        </button>
      )}
      {!previewOnly && (
        <button aria-label="Comments" title="Comments" onClick={openComments}>
          <MessageSquare size={20} />
        </button>
      )}
    </nav>
  );
}
