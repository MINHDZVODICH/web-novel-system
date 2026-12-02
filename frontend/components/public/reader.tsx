"use client";
import { languages } from "@/lib/reader-translation";
import { useReaderTranslation } from "./use-reader-translation";
import Image from "next/image";
import Link from "next/link";
import { chapterTitle } from "@/lib/chapter-label";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { ArrowUp, Bookmark, MessageSquare, X } from "lucide-react";
import {
  bookKey,
  bookPath,
  getBookChapters,
  readerChapters,
  type Book,
  type ReaderChapter,
} from "@/lib/public-data";
import { saveProgress, useSavedIds } from "@/lib/history";
import { usePreferences } from "../preferences";
import { readAccount, useLocalAccount } from "@/lib/local-account";
import { useMember } from "../member/member-provider";
import { apiRequest } from "@/shared/api/client";
import { isDarkColor } from "@/lib/theme";
import { Dialog } from "../dialog";
import { Comments } from "./common";
import { PublicDiscussion } from "./public-discussion";
import { useWorkInteraction } from "./work-library-actions";
import {
  defaults,
  parseSettings,
  readableTextColor,
  type ReaderSettings,
} from "./reader-types";
import { ChapterNav } from "./reader-nav";
import { ReaderRail } from "./reader-rail";
import { ReaderSettingsDialog } from "./reader-settings-dialog";
import { ReaderChaptersDialog } from "./reader-chapters-dialog";

export type { ReaderSettings };
export { defaults, parseSettings };

export function ReaderView({
  chapter,
  book,
  chapterChoices,
  previewOnly = false,
  backHref,
}: {
  chapter: ReaderChapter;
  book: Book;
  previewOnly?: boolean;
  backHref?: string;
  chapterChoices?: {
    number: number;
    title: string;
    created: string;
    age: string;
  }[];
}) {
  useEffect(() => { window.speechSynthesis?.getVoices(); }, []);
  const translation = useReaderTranslation(`${book.slug}:${chapter.number}`, chapter.paragraphs || [], chapter.medium === "novel" && !previewOnly);
  useEffect(() => { window.speechSynthesis?.cancel(); setSpeaking(false); }, [translation.displayParagraphs, translation.language]);
  const [settings, setSettings] = useState<ReaderSettings>(
      chapter.referenceLayout ? { ...defaults, progress: false } : defaults,
    ),
    [panel, setPanel] = useState<"settings" | "chapters" | "comments" | null>(
      null,
    ),
    [percent, setPercent] = useState(0),
    [speaking, setSpeaking] = useState(false),
    [notice, setNotice] = useState("");
  const [chapterQuery, setChapterQuery] = useState("");
  const [settingsReady, setSettingsReady] = useState(false);
  const commentsActive = useRef(false);
  const [settingsPinned, setSettingsPinned] = useState(false);

  const { bookmarks, toggleBookmark } = usePreferences(),
    router = useRouter();
  const member = useMember();
  const { user, ready } = useLocalAccount();

  useEffect(() => {
    if (previewOnly) return;
    const key = bookKey(book);
    const entry = member.data.bookmarks[key];
    if (
      user &&
      member.ready &&
      member.data.autoReading !== "Never" &&
      (entry || member.data.autoReading === "Always") &&
      (!entry || !["Reading", "Rereading"].includes(entry.status))
    )
      member.bookmark(key, "Reading");
  }, [user?.username, member.ready, book.slug, member.data.autoReading]);

  useEffect(() => {
    if (previewOnly || !user || !member.ready) return;
    let last = Date.now(),
      active = document.visibilityState === "visible";
    const record = () => {
      const now = Date.now(),
        seconds = Math.min(120, Math.floor((now - last) / 1000));
      last = now;
      if (active && seconds > 0 && readAccount())
        member.update((d) => {
          const day = new Date().toISOString().slice(0, 10);
          d.readingSeconds[day] = Math.min(
            86400,
            (d.readingSeconds[day] || 0) + seconds,
          );
          return d;
        });
      active = document.visibilityState === "visible";
    };
    const timer = setInterval(record, 15000);
    document.addEventListener("visibilitychange", record);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", record);
      record();
    };
  }, [user?.username, member.ready]);

  const interaction = useWorkInteraction(previewOnly ? undefined : book.workId);
  const saved = book.workId ? Boolean(interaction.state?.bookmarked) : bookmarks.includes(bookKey(book));
  const read = useSavedIds("chikari-read:" + bookKey(book));
  const path = bookPath(book),
    isNovel = chapter.medium === "novel",
    progressRef = useRef(0);

  useEffect(() => {
    try {
      setSettings(
        parseSettings(
          localStorage.getItem("chikari-reader-settings") || "{}",
          chapter.referenceLayout ? { ...defaults, progress: false } : defaults,
        ),
      );
    } catch {
      /* Defaults remain usable. */
    } finally {
      setSettingsReady(true);
    }
    return () => {
      window.speechSynthesis?.cancel();
    };
  }, []);

  function update(next: Partial<ReaderSettings>) {
    setSettings((previous) => {
      const value = { ...previous, ...next };
      if (value.autoTextColor && (next.background !== undefined || next.autoTextColor === true)) {
        value.textColor = readableTextColor(value.background, value.textColor);
      }
      try {
        if (!previewOnly)
          localStorage.setItem(
            "chikari-reader-settings",
            JSON.stringify(value),
          );
      } catch {
        /* Keep session preferences. */
      }
      return value;
    });
  }

  useEffect(() => {
    if (previewOnly) return;
    let lastSaved: number | undefined;
    const persist = () => {
      if (lastSaved === progressRef.current) return;
      lastSaved = progressRef.current;
      saveProgress({
        key: bookKey(book),
        slug: book.slug,
        medium: book.medium,
        title: book.title,
        image: book.image,
        chapter: chapter.number,
        chapterTitle: chapter.title,
        percent: progressRef.current,
        updated: Date.now(),
        workId: chapter.workId,
        chapterId: chapter.chapterId,
      }, user?.id ?? null);
    };
    persist();
    let timer: ReturnType<typeof setTimeout> | undefined;
    function scroll() {
      const total = document.documentElement.scrollHeight - innerHeight;
      const value =
        total > 0
          ? Math.min(100, Math.max(0, Math.round((scrollY / total) * 100)))
          : 0;
      progressRef.current = value;
      setPercent(value);
      if (timer) clearTimeout(timer);
      timer = setTimeout(persist, 200);
    }
    window.addEventListener("scroll", scroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", scroll);
      if (timer) clearTimeout(timer);
      persist();
    };
  }, [book, chapter, previewOnly, user?.id]);

  const readingTicketRef = useRef<{
    chapterId: string;
    ticket: string;
    readyAt: number;
  } | null>(null);
  const viewEventSentRef = useRef<string | null>(null);
  const completeEventSentRef = useRef<string | null>(null);

  useEffect(() => {
    if (!ready || previewOnly || !chapter.workId || !chapter.chapterId) return;
    const workId = chapter.workId;
    const chapterId = chapter.chapterId;
    const actorScope = `${user?.id ?? "guest"}:${chapterId}`;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    readingTicketRef.current = null;

    apiRequest<{
      ticket: string;
      expiresAt: string;
      minimumViewAgeMs: number;
    }>(
      `/reading/works/${encodeURIComponent(workId)}/chapters/${encodeURIComponent(chapterId)}/tickets`,
      {
        method: "POST",
        signal: controller.signal,
        body: { contentMode: "all" },
      },
    )
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        const waitMs = Math.max(3000, data.minimumViewAgeMs || 3000);
        readingTicketRef.current = {
          chapterId,
          ticket: data.ticket,
          readyAt: Date.now() + waitMs,
        };
        timer = setTimeout(() => {
          if (
            controller.signal.aborted ||
            viewEventSentRef.current === actorScope
          )
            return;
          viewEventSentRef.current = actorScope;
          void apiRequest("/reading/events", {
            method: "POST",
            keepalive: true,
            body: {
              ticket: data.ticket,
              eventId: crypto.randomUUID(),
              kind: "view",
            },
          }).catch(() => {});
        }, waitMs + 50);
      })
      .catch(() => {});

    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [ready, user?.id, chapter.workId, chapter.chapterId, previewOnly]);

  useEffect(() => {
    if (
      !ready ||
      previewOnly ||
      !user?.id ||
      !chapter.chapterId ||
      percent < 98
    )
      return;
    const actorScope = `${user.id}:${chapter.chapterId}`;
    if (completeEventSentRef.current === actorScope) return;
    const currentTicket = readingTicketRef.current;
    if (!currentTicket || currentTicket.chapterId !== chapter.chapterId)
      return;
    const delay = Math.max(0, currentTicket.readyAt - Date.now() + 50);
    const timer = setTimeout(() => {
      if (completeEventSentRef.current === actorScope) return;
      completeEventSentRef.current = actorScope;
      void apiRequest("/reading/events", {
        method: "POST",
        keepalive: true,
        body: {
          ticket: currentTicket.ticket,
          eventId: crypto.randomUUID(),
          kind: "complete",
          endVisible: true,
        },
      }).catch(() => {});
    }, delay);
    return () => clearTimeout(timer);
  }, [ready, percent, chapter.chapterId, previewOnly, user?.id]);

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        panel
      )
        return;
      if (e.key === "s") {
        e.preventDefault();
        setPanel("settings");
      }
      if (e.key === "ArrowRight" && chapter.next != null)
        router.push(path + "/" + chapter.next);
      if (e.key === "ArrowLeft" && chapter.prev != null)
        router.push(path + "/" + chapter.prev);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [chapter.next, chapter.prev, path, panel, router]);

  useEffect(() => {
    if (!settings.continuous || panel || chapter.next == null || translation.status.startsWith("Translating")) return;
    let navigating = false;
    function continueChapter() {
      if (commentsActive.current) return;
      const scrollable = document.documentElement.scrollHeight - innerHeight;
      if (
        !navigating &&
        scrollY > 100 &&
        scrollable > 0 &&
        scrollY >= scrollable - 12
      ) {
        navigating = true;
        router.push(path + "/" + chapter.next);
      }
    }
    window.addEventListener("scroll", continueChapter, { passive: true });
    return () => window.removeEventListener("scroll", continueChapter);
  }, [settings.continuous, panel, chapter.next, path, router, translation.status]);

  useEffect(() => {
    if (
      settings.autoScroll === "Off" ||
      panel ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const id = setInterval(
      () =>
        window.scrollBy({
          top: settings.autoScroll === "Creep" ? 2 : innerHeight * 0.8,
          behavior: settings.autoScroll === "Creep" ? "instant" : "smooth",
        }),
      settings.autoScroll === "Creep" ? 40 : 5000,
    );
    return () => clearInterval(id);
  }, [settings.autoScroll, panel]);

  function openComments() {
    if (previewOnly) return;
    if (!chapter.referenceLayout) {
      setPanel("comments");
      return;
    }
    commentsActive.current = true;
    setPanel(null);
    requestAnimationFrame(() =>
      document.getElementById("chapter-comments")?.scrollIntoView({
        block: "start",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      }),
    );
  }

  function speak() {
    if (!("speechSynthesis" in window)) {
      setNotice("Text-to-speech is not supported in this browser.");
      return;
    }
    if (speaking) {
      speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(
      translation.displayParagraphs.join("\n\n") || "",
    );
    const locales: Record<string, string> = { vi: "vi-VN", en: "en-US", "zh-CN": "zh-CN", ja: "ja-JP", ko: "ko-KR" };
    const language = translation.language || "en";
    const locale = locales[language] || "en-US";
    const normalize = (value: string) => value.replace(/_/g, "-").toLowerCase();
    const voices = speechSynthesis.getVoices();
    const matchesLanguage = (voice: SpeechSynthesisVoice) => normalize(voice.lang).split("-")[0] === normalize(locale).split("-")[0];
    const voice = voices.find(voice => normalize(voice.lang) === normalize(locale))
      || voices.find(voice => matchesLanguage(voice) && voice.default)
      || voices.find(matchesLanguage);
    if (!voice) {
      setNotice(`No ${languages.find(([id]) => id === language)?.[1] || "English"} voice is available on this device.`);
      return;
    }
    utterance.lang = locale;
    utterance.voice = voice;
    utterance.volume = settings.volume / 100;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => {
      setSpeaking(false);
      setNotice("No speech voice is available in this browser.");
    };
    speechSynthesis.speak(utterance);
    setSpeaking(true);
  }

  const choices =
    chapterChoices ??
    (chapter.referenceLayout
      ? getBookChapters(book)
      : Object.values(readerChapters)
          .filter((c) => c.medium === chapter.medium && c.slug === chapter.slug)
          .sort((a, b) => b.number - a.number)
          .map((c) => ({
            number: c.number,
            title: c.title,
            created: "",
            age: "",
          })));

  const textStyle: CSSProperties = {
    fontSize: settings.fontSize,
    lineHeight: settings.lineHeight,
    maxWidth: chapter.referenceLayout
      ? `min(100%, calc(${settings.textWidth} / 100 * clamp(40rem, 93vw, 71rem)))`
      : `calc(${settings.textWidth} / 100 * clamp(40rem, 93vw, 71rem))`,
    fontFamily:
      settings.font === "Georgia"
        ? "Georgia,serif"
        : settings.font === "Lora"
          ? "Lora,Georgia,serif"
          : settings.font === "Dyslexic"
            ? "OpenDyslexic,Verdana,sans-serif"
            : undefined,
    "--reader-text-max": `calc(${settings.textWidth} / 100 * clamp(40rem, 93vw, 71rem))`,
    "--paragraph-space": `${settings.spacing}em`,
  } as CSSProperties;

  return (
    <div
      className={`reader-page ${isNovel ? "novel-reader" : "comic-reader"} ${chapter.referenceLayout ? "reference-reader" : ""} ${chapter.referenceLayout && settingsPinned && panel === "settings" ? "settings-pinned" : ""}`}
      data-reader-theme={isDarkColor(settings.background) ? "dark" : "light"}
      data-reader-ready={settingsReady ? "true" : undefined}
      style={
        {
          "--background": settingsReady
            ? settings.background
            : "var(--initial-reader-background, var(--reader-background))",
          "--foreground": settingsReady
            ? settings.textColor
            : "var(--initial-reader-foreground, var(--reader-foreground))",
          background: "var(--background)",
          color: "var(--foreground)",
        } as CSSProperties
      }
    >
      <ReaderRail
        chapter={chapter}
        backHref={backHref}
        path={path}
        isNovel={isNovel}
        speaking={speaking}
        speak={speak}
        openComments={openComments}
        onOpenSettings={() => setPanel("settings")}
        setNotice={setNotice}
        previewOnly={previewOnly}
      />

      <main id="main-content" className="reader-content">
        {isNovel ? (
          <>
            <header className="novel-chapter-heading">
              <div className="novel-chapter-title-row">
                <Link href={backHref || path}>
                  <h1>{chapter.seriesTitle}</h1>
                </Link>
                {previewOnly && (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => window.close()}
                  >
                    Close preview
                  </button>
                )}
              </div>
              <p>{chapterTitle(chapter.number, chapter.title)}</p>
              <ChapterNav
                chapter={chapter}
                path={path}
                onPicker={() => setPanel("chapters")}
              />
            </header>
            <article className="novel-text" style={textStyle}>
              {!chapter.paragraphs?.length && (
                <p>This chapter’s text is unavailable.</p>
              )}
              {translation.displayParagraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </article>
          </>
        ) : (
          <div
            className={`comic-strip ${settings.natural ? "natural-strip" : ""}`}
            style={
              {
                "--strip-width": `${settings.stripWidth}vw`,
                gap: settings.stripGap,
              } as CSSProperties
            }
          >
            {chapter.pages.map((src, i) => (
              <Image
                key={src}
                src={src}
                alt={`Page ${i + 1}`}
                width={800}
                height={1200}
                preload={i === 0}
                className="comic-page"
              />
            ))}
          </div>
        )}
        {chapter.referenceLayout ? (
          <>
            <div className="reader-chapter-end">
              <ChapterNav
                chapter={chapter}
                path={path}
                onPicker={() => setPanel("chapters")}
              />
              {chapter.preview && (
                <p className="reader-preview-note">Preview text</p>
              )}
            </div>
            {!previewOnly && (
              <section
                id="chapter-comments"
                className="book-discussion reader-inline-comments"
              >
                {chapter.chapterId ? (
                  <PublicDiscussion target={{ type: "chapter", id: chapter.chapterId }} />
                ) : (
                  <Comments
                    items={chapter.comments}
                    bookStyle
                    scope={path + "/" + chapter.number}
                  />
                )}
              </section>
            )}
          </>
        ) : (
          <div className="reader-chapter-end">
            {!isNovel && (
              <p>Preview: {chapter.pages.length} pages from this chapter</p>
            )}
            <ChapterNav
              chapter={chapter}
              path={path}
              onPicker={() => setPanel("chapters")}
            />
            <div className="reader-end-actions">
              <button
                className="button secondary"
              disabled={Boolean(book.workId && user && (!interaction.state || interaction.busy))}
              onClick={() => {
                if (!book.workId) toggleBookmark(bookKey(book));
                else if (user) void interaction.change();
                else router.push("/login");
              }}
              >
                <Bookmark size={16} fill={saved ? "currentColor" : "none"} />
                {saved ? "Bookmarked" : "Bookmark"}
              </button>
              <button className="button secondary" onClick={openComments}>
                <MessageSquare size={16} />
                Comments
              </button>
              <button
                className="button secondary"
                onClick={() =>
                  window.scrollTo({ top: 0, behavior: "smooth" })
                }
              >
                <ArrowUp size={16} />
                Back to top
              </button>
            </div>
          </div>
        )}
      </main>

      {(settings.progress ||
        (chapter.referenceLayout && settings.chapterIndicator)) && (
        <span
          className="reader-progress"
          data-position={
            chapter.referenceLayout
              ? settings.progressPosition
              : "bottom-center"
          }
          aria-label="Reading progress"
        >
          {chapter.referenceLayout &&
            settings.chapterIndicator &&
            `Chapter ${chapter.number} `}
          {settings.progress && `${percent}%`}
        </span>
      )}

      {chapter.referenceLayout && settings.progressBar && (
        <div className="reader-progress-bar" style={{ width: `${percent}%` }} />
      )}

      {notice && (
        <p className="reader-notice" role="status">
          {notice}
          <button aria-label="Dismiss notice" onClick={() => setNotice("")}>
            <X size={14} />
          </button>
        </p>
      )}

      <ReaderSettingsDialog
        translation={translation}
        open={panel === "settings"}
        onClose={() => setPanel(null)}
        chapter={chapter}
        settings={settings}
        settingsPinned={settingsPinned}
        setSettingsPinned={setSettingsPinned}


        openComments={openComments}
        onPrevChapter={() => {
          setPanel(null);
          router.push(path + "/" + chapter.prev);
        }}
        onNextChapter={() => {
          setPanel(null);
          router.push(path + "/" + chapter.next);
        }}
        onOpenChapters={() => setPanel("chapters")}
        update={update}
        isNovel={isNovel}
        previewOnly={previewOnly}
      />

      <ReaderChaptersDialog
        open={panel === "chapters"}
        onClose={() => setPanel(null)}
        chapter={chapter}
        choices={choices}
        chapterQuery={chapterQuery}
        setChapterQuery={setChapterQuery}
        path={path}
        isNovel={isNovel}
        previewOnly={previewOnly}
        read={read}
      />

      <Dialog
        open={!previewOnly && panel === "comments"}
        onClose={() => setPanel(null)}
        title="Chapter comments"
        className="reader-comments-dialog"
      >
        {panel === "comments" && (chapter.chapterId
          ? <PublicDiscussion target={{ type: "chapter", id: chapter.chapterId }} />
          : <Comments items={chapter.comments} />)}
      </Dialog>
    </div>
  );
}
