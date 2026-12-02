"use client";

import Link from "next/link";
import { useEffect, useState, useCallback } from "react";
import { Save } from "lucide-react";
import { chapterContent, type PublishedVersion } from "@/lib/chapter-versions";
import {
  useAuthor,
  validateBook,
  validateChapter,
  ownedWorkToManuscript,
  chapterDraftToChapter,
  chapterSummaryToChapter,
  type Chapter,
  type Manuscript,
} from "./author-store";
import { LockedNovel, useAuthorTask } from "./studio";
import { ChapterEditorHeader } from "./chapter-editor-header";
import { ChapterPublicationFields } from "./chapter-publication-fields";
import { getOwnedNovel } from "@/features/author/api";
import {
  getChapterDraft,
  getPublishedChapter,
  listAllOwnedChapters,
  listOwnedPublishedChapters,
  createChapterDraft,
  saveChapterDraft,
  publishChapter,
  scheduleChapter,
  cancelChapterSchedule,
} from "@/features/chapters/api";

function freshChapter(book: Manuscript): Chapter {
  return {
    id: crypto.randomUUID(),
    number:
      Math.max(
        0,
        ...book.chapters.flatMap((c) => [
          c.number,
          c.publishedVersion?.number || 0,
        ]),
      ) + 1,
    title: "",
    body: "",
    state: "draft",
    scheduledAt: "",
    notified: false,
    updated: new Date().toISOString(),
    version: 1,
  };
}

export function ChapterEditor({
  id,
  chapterId,
}: {
  id?: string;
  chapterId?: string;
}) {
  const author = useAuthor();
  const [book, setBook] = useState<Manuscript | null>(() => {
    return author.mine.find((b) => b.id.toLowerCase() === id?.toLowerCase()) || null;
  });
  const [loading, setLoading] = useState(!book);
  const [loadError, setLoadError] = useState("");

  const reload = useCallback(async () => {
    if (!id) return;
    try {
      const [work, summaries, pubSummaries] = await Promise.all([
        getOwnedNovel(id),
        listAllOwnedChapters(id),
        listOwnedPublishedChapters(id).catch(() => []),
      ]);
      const pubById = new Map(pubSummaries.map((p) => [p.id, p]));
      const chapters = summaries.map((s) => {
        const ch = chapterSummaryToChapter(s);
        const pub = pubById.get(s.id);
        return pub
          ? { ...ch, publishedTitle: pub.title, publishedAt: pub.publishedAt }
          : ch;
      });
      setBook(ownedWorkToManuscript(work, chapters));
      setLoadError("");
    } catch (e) {
      setLoadError((e as Error).message || "Chapter not found.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (loading) {
    return (
      <main id="main-content" className="main">
        <p role="status">Loading chapter editor…</p>
      </main>
    );
  }

  if (!book || loadError) {
    return (
      <section className="studio-empty">
        <h1>Chapter not found</h1>
        <Link href="/author">My novels</Link>
      </section>
    );
  }

  if (book.locked) return <LockedNovel id={book.id} />;
  return (
    <Editor
      key={id + ":" + (chapterId || "new")}
      book={book}
      chapterId={chapterId}
      onRefresh={reload}
    />
  );
}

function Editor({
  book,
  chapterId,
  onRefresh,
}: {
  book: Manuscript;
  chapterId?: string;
  onRefresh: () => Promise<void>;
}) {
  const author = useAuthor(),
    { busy, run } = useAuthorTask();

  const [chapter, setChapter] = useState<Chapter>(() => freshChapter(book));
  const [current, setCurrent] = useState<Chapter | undefined>(undefined);
  const [loadingChapter, setLoadingChapter] = useState(Boolean(chapterId));
  const [dirty, setDirty] = useState(false),
    [accepted, setAccepted] = useState(false);
  const [later, setLater] = useState(false);
  const [error, setError] = useState(""),
    [saveError, setSaveError] = useState(""),
    [notice, setNotice] = useState("");

  useEffect(() => {
    if (!chapterId) {
      return;
    }
    const controller = new AbortController();
    let active = true;
    setLoadingChapter(true);
    (async () => {
      try {
        const draft = await getChapterDraft(
          book.id,
          chapterId,
          controller.signal,
        );
        let existingPub: PublishedVersion | undefined;
        let publishedTitle: string | undefined;
        if (
          draft.publishedRevisionId &&
          draft.publishedRevisionId !== draft.draftRevisionId &&
          draft.state !== "published"
        ) {
          try {
            const pubSnapshot = await getPublishedChapter(
              book.id,
              chapterId,
              controller.signal,
            );
            publishedTitle = pubSnapshot.title;
            if (typeof pubSnapshot.body === "string") {
              existingPub = {
                number: pubSnapshot.number,
                title: pubSnapshot.title,
                body: pubSnapshot.body,
                publishedAt: pubSnapshot.publishedAt,
              };
            }
          } catch {
            // Work may be private/hidden; fetch published title metadata from owned endpoint
            try {
              const pubList = await listOwnedPublishedChapters(
                book.id,
                controller.signal,
              );
              const match = pubList.find((p) => p.id === chapterId);
              if (match) publishedTitle = match.title;
            } catch {
              /* Published title lookup is best-effort */
            }
          }
        }
        if (!active || controller.signal.aborted) return;
        const seedChapter: Chapter | undefined = existingPub
          ? ({
              publishedVersion: existingPub,
              publishedTitle: existingPub.title,
            } as Chapter)
          : publishedTitle
            ? ({ publishedTitle } as Chapter)
            : undefined;
        const mapped = chapterDraftToChapter(draft, seedChapter);
        setChapter(mapped);
        setCurrent(mapped);
        setLater(mapped.state === "scheduled");
      } catch (e) {
        if (!active || controller.signal.aborted) return;
        setError((e as Error).message || "Could not load chapter draft.");
      } finally {
        if (active && !controller.signal.aborted) setLoadingChapter(false);
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [book.id, chapterId]);

  const queued = current?.state === "scheduled";
  const blocked =
    (book.status === "completed" &&
      !current?.publishedVersion &&
      !current?.publishedAt &&
      current?.state !== "published") ||
    (!current && (book.chapters.length >= 200 || chapter.number > 200));

  useEffect(() => {
    if (new URLSearchParams(location.search).get("created") === "1")
      setNotice("Novel created successfully. Your first chapter is a draft.");
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function patch(value: Partial<Chapter>) {
    author.clearError();
    setChapter((c) => ({ ...c, ...value }));
    setDirty(true);
    setError("");
    setSaveError("");
    setNotice("");
  }

  async function save(action: "save" | "publish" | "schedule" | "cancel") {
    setError("");
    setSaveError("");
    setNotice("");

    if (action === "save" && queued) {
      setSaveError("The current version is scheduled for publication.");
      return;
    }

    try {
      if (blocked) {
        throw Error(
          book.status === "completed"
            ? "This novel is completed. Reopen it as Ongoing before adding chapters."
            : "This novel has reached 200 chapters.",
        );
      }

      if ((action === "publish" || action === "schedule") && !accepted) {
        throw Error("Confirm the content guidelines before publishing.");
      }

      const key = crypto.randomUUID();

      if (action === "cancel") {
        if (!current || current.state !== "scheduled") {
          throw Error("This chapter has no scheduled publication.");
        }
        const updated = await cancelChapterSchedule(
          book.id,
          current.id,
          current.version || 1,
          key,
        );
        const mapped = chapterDraftToChapter(updated, chapter);
        setChapter(mapped);
        setCurrent(mapped);
        setLater(false);
        setNotice("Scheduled publication cancelled.");
        await onRefresh();
        await author.refresh();
        return;
      }

      if (action === "save") {
        if (
          !Number.isInteger(chapter.number) ||
          chapter.number < 1 ||
          chapter.number > 200
        ) {
          throw Error("Use a chapter number between 1 and 200.");
        }

        if (!current) {
          // Create new draft chapter
          const created = await createChapterDraft(
            book.id,
            {
              number: chapter.number,
              title: chapter.title.trim(),
              content: { kind: "text", body: chapter.body },
              sourceMode: "text",
              policyVersion: 1,
              expectedWorkVersion: book.version,
            },
            key,
          );
          const mapped = chapterDraftToChapter(created);
          setChapter(mapped);
          setCurrent(mapped);
          setDirty(false);
          setNotice("Saved privately. This chapter has not been published.");
          window.history.replaceState(
            null,
            "",
            `/author/works/${book.id}/write/${mapped.id}`,
          );
        } else {
          // Save existing draft chapter
          const savedDraft = await saveChapterDraft(
            book.id,
            current.id,
            {
              title: chapter.title.trim(),
              content: { kind: "text", body: chapter.body },
              sourceMode: "text",
              policyVersion: 1,
              expectedVersion: current.version || 1,
            },
            key,
          );
          const mapped = chapterDraftToChapter(savedDraft, chapter);
          setChapter(mapped);
          setCurrent(mapped);
          setDirty(false);
          setNotice(
            mapped.state === "published"
              ? "Saved. Readers continue to see the published version."
              : "Saved privately. This chapter has not been published.",
          );
        }
        await onRefresh();
        await author.refresh();
        return;
      }

      if (action === "schedule") {
        if (!chapter.scheduledAt || Date.parse(chapter.scheduledAt) <= Date.now()) {
          throw Error("Schedule a time in the future.");
        }

        let chapterToScheduleId = current?.id;
        let expectedVer = current?.version || 1;

        if (!current) {
          // First create draft
          const created = await createChapterDraft(
            book.id,
            {
              number: chapter.number,
              title: chapter.title.trim(),
              content: { kind: "text", body: chapter.body },
              sourceMode: "text",
              policyVersion: 1,
              expectedWorkVersion: book.version,
            },
            key,
          );
          chapterToScheduleId = created.id;
          expectedVer = created.version;
        }

        const scheduled = await scheduleChapter(
          book.id,
          chapterToScheduleId!,
          {
            expectedVersion: expectedVer,
            draft: {
              title: chapter.title.trim(),
              content: { kind: "text", body: chapter.body },
              sourceMode: "text",
              policyVersion: 1,
            },
            publishAt: new Date(chapter.scheduledAt).toISOString(),
            acceptedGuidelines: true,
          },
          crypto.randomUUID(),
        );

        const mapped = chapterDraftToChapter(scheduled, chapter);
        setChapter(mapped);
        setCurrent(mapped);
        setDirty(false);
        setNotice("Publication scheduled.");
        await onRefresh();
        await author.refresh();
        return;
      }

      if (action === "publish") {
        if (chapter.body.trim().length < 300 || chapter.body.length > 50000) {
          throw Error("Write 300–50,000 characters before publishing.");
        }

        let chapterToPublishId = current?.id;
        let expectedVer = current?.version || 1;

        if (!current) {
          const created = await createChapterDraft(
            book.id,
            {
              number: chapter.number,
              title: chapter.title.trim(),
              content: { kind: "text", body: chapter.body },
              sourceMode: "text",
              policyVersion: 1,
              expectedWorkVersion: book.version,
            },
            key,
          );
          chapterToPublishId = created.id;
          expectedVer = created.version;
        }

        const published = await publishChapter(
          book.id,
          chapterToPublishId!,
          {
            expectedVersion: expectedVer,
            draft: {
              title: chapter.title.trim(),
              content: { kind: "text", body: chapter.body },
              sourceMode: "text",
              policyVersion: 1,
            },
            acceptedGuidelines: true,
          },
          crypto.randomUUID(),
        );

        const mapped = chapterDraftToChapter(published, chapter);
        setChapter(mapped);
        setCurrent(mapped);
        setDirty(false);
        setLater(false);
        setAccepted(false);
        setNotice("Chapter published successfully.");
        await onRefresh();
        await author.refresh();
        return;
      }
    } catch (e) {
      const msg = (e as Error).message || "Operation failed.";
      if (action === "save") {
        setSaveError(msg);
      } else {
        setError(msg);
      }
    }
  }

  function preview() {
    try {
      for (const key of Object.keys(sessionStorage)) {
        if (
          key.startsWith("novelverse-chapter-preview:") ||
          key.startsWith("chikari-chapter-preview:")
        ) {
          sessionStorage.removeItem(key);
        }
      }
      const token = crypto.randomUUID();
      sessionStorage.setItem(
        "novelverse-chapter-preview:" + token,
        JSON.stringify({
          bookId: book.id,
          owner: book.owner,
          editorHref: `/author/works/${book.id}/write${current ? "/" + current.id : ""}`,
          chapter: chapterContent(chapter),
        }),
      );
      const popup = window.open(
        `/author/works/${book.id}/preview?token=${token}`,
        "_blank",
      );
      if (!popup) throw Error("Allow pop-ups to open the reader preview.");
      popup.opener = null;
    } catch (e) {
      setError(
        (e as Error).message ||
          "Could not open preview. Allow browser storage and try again.",
      );
    }
  }

  return (
    <>
      <ChapterEditorHeader
        book={book}
        chapter={chapter}
        current={current}
        dirty={dirty}
        notice={notice}
        blocked={blocked}
        queued={queued}
        onPreview={preview}
      />

      <form
        className="studio-form studio-single-editor"
        aria-busy={busy}
        onSubmit={(e) => {
          e.preventDefault();
          void run(() =>
            save(
              queued || current?.state === "scheduled"
                ? "cancel"
                : later
                  ? "schedule"
                  : "publish",
            ),
          );
        }}
      >
        <fieldset
          disabled={busy || blocked || queued}
          className="studio-editor-fields"
        >
          <div className="studio-field-pair">
            <label>
              Chapter number
              <input
                type="number"
                min={1}
                max={200}
                value={chapter.number}
                onChange={(e) => patch({ number: Number(e.target.value) })}
              />
            </label>
            <label>
              Chapter title
              <input
                maxLength={100}
                value={chapter.title}
                onChange={(e) => patch({ title: e.target.value })}
              />
            </label>
          </div>
          <label>
            Chapter content
            <textarea
              className="studio-writing"
              aria-label="Chapter content"
              rows={20}
              maxLength={50000}
              value={chapter.body}
              onChange={(e) => patch({ body: e.target.value })}
              placeholder="Continue your story…"
            />
            <small>
              {chapter.body.length.toLocaleString()}/50,000 characters · minimum
              300 to publish
            </small>
          </label>
        </fieldset>

        <div className="studio-editor-save">
          <button
            type="button"
            className="button secondary"
            disabled={busy || blocked}
            onClick={() => void run(() => save("save"))}
          >
            <Save size={16} />
            Save
          </button>
          {saveError && (
            <p role="alert" className="studio-error">
              {saveError}
            </p>
          )}
        </div>

        <ChapterPublicationFields
          book={book}
          current={current}
          chapter={chapter}
          patch={patch}
          busy={busy}
          blocked={blocked}
          queued={queued}
          later={later}
          setLater={setLater}
          accepted={accepted}
          setAccepted={setAccepted}
          error={error}
          setError={setError}
        />
      </form>
    </>
  );
}
