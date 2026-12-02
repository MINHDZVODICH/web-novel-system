"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback } from "react";
import { ArrowLeft } from "lucide-react";
import { accountId, useLocalAccount } from "@/lib/local-account";
import { CoverLightbox } from "./cover-lightbox";
import {
  useAuthor,
  validateBook,
  ownedWorkToManuscript,
  chapterSummaryToChapter,
  type Chapter,
  type Manuscript,
} from "./author-store";
import {
  LockedNovel,
  Status,
  useAuthorTask,
} from "./studio";
import { ManageChaptersTab } from "./manage-chapters-tab";
import { ManageDetailsTab } from "./manage-details-tab";
import { ManageNovelDialogs } from "./manage-novel-dialogs";
import {
  getOwnedNovel,
  updateWorkDetails,
  updateWorkStatus,
  updateWorkVisibility,
  deleteWork,
  getTaxonomies,
  getStatusWarningPreferences,
  setStatusWarningPreference,
} from "@/features/author/api";
import {
  listAllOwnedChapters,
  listOwnedPublishedChapters,
  importChapterArchive,
  bulkPublishChapters,
  bulkScheduleChapters,
} from "@/features/chapters/api";
import { readLocalCover, uploadImage } from "@/features/media/cover";
import type { ContentRating, WorkLanguage } from "@/features/author/models";

export function ManageNovel({ id }: { id: string }) {
  const author = useAuthor();
  const [book, setBook] = useState<Manuscript | null>(() => {
    return author.mine.find((b) => b.id.toLowerCase() === id.toLowerCase()) || null;
  });
  const [loading, setLoading] = useState(!book);
  const [loadError, setLoadError] = useState("");

  const reload = useCallback(async () => {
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
      setLoadError((e as Error).message || "Story not found.");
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
        <p role="status">Loading your novel…</p>
      </main>
    );
  }

  if (!book || loadError) {
    return (
      <section className="studio-empty">
        <h1>Novel not found</h1>
        <Link href="/author">My novels</Link>
      </section>
    );
  }

  if (book.locked) return <LockedNovel id={id} />;
  return <Manager key={book.id + ":" + book.version} initialBook={book} onRefresh={reload} />;
}

function Manager({
  initialBook,
  onRefresh,
}: {
  initialBook: Manuscript;
  onRefresh: () => Promise<void>;
}) {
  const author = useAuthor(),
    router = useRouter(),
    { user } = useLocalAccount(),
    { busy, run } = useAuthorTask();

  const [book, setBook] = useState<Manuscript>(initialBook);
  const [chapters, setChapters] = useState<Chapter[]>(initialBook.chapters);
  const [tab, setTab] = useState("Chapters"),
    [edit, setEdit] = useState(initialBook),
    [genres, setGenres] = useState(initialBook.genres),
    [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState(""),
    [error, setError] = useState(""),
    [modal, setModal] = useState<"" | "status" | "delete">("");
  const [status, setStatus] = useState<Manuscript["status"]>(initialBook.status),
    [confirming, setConfirming] = useState(false),
    [skipWarning, setSkipWarning] = useState(false);
  const [uploading, setUploading] = useState(false),
    [importing, setImporting] = useState(false);
  const [pendingCover, setPendingCover] = useState<{ file: File; assetId?: string } | null>(null);
  const [coverOpen, setCoverOpen] = useState(false);
  const [chapterFilter, setChapterFilter] = useState<"draft" | "published" | null>(null);
  const [chapterSearch, setChapterSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [ascending, setAscending] = useState(false);
  const [selectedChapters, setSelectedChapters] = useState<string[]>([]);
  const [scheduleSelected, setScheduleSelected] = useState(false);
  const [publicationTime, setPublicationTime] = useState("");
  const [acceptGuidelines, setAcceptGuidelines] = useState(false);

  const reloadChapters = useCallback(async () => {
    try {
      const [summaries, pubSummaries] = await Promise.all([
        listAllOwnedChapters(book.id),
        listOwnedPublishedChapters(book.id).catch(() => []),
      ]);
      const pubById = new Map(pubSummaries.map((p) => [p.id, p]));
      const mapped = summaries.map((s) => {
        const ch = chapterSummaryToChapter(s);
        const pub = pubById.get(s.id);
        return pub
          ? { ...ch, publishedTitle: pub.title, publishedAt: pub.publishedAt }
          : ch;
      });
      setChapters(mapped);
      setBook((b) => ({ ...b, chapters: mapped }));
    } catch {
      /* ignore */
    }
  }, [book.id]);

  useEffect(() => {
    void reloadChapters();
  }, [reloadChapters]);

  const visibleChapters = [...chapters]
    .filter(
      (c) =>
        (!chapterFilter || c.state === chapterFilter) &&
        `${c.number} ${c.title}`.toLowerCase().includes(chapterSearch.trim().toLowerCase()),
    )
    .sort((a, b) => (ascending ? a.number - b.number : b.number - a.number));

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function patch(value: Partial<Manuscript>) {
    author.clearError();
    setEdit((b) => ({ ...b, ...value }));
    setDirty(true);
    setError("");
    setNotice("");
  }

  async function chooseCover(file: File) {
    setUploading(true);
    setError("");
    try {
      const { previewDataUrl } = await readLocalCover(file);
      setPendingCover({ file });
      patch({ cover: previewDataUrl });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not read the cover image.");
    } finally {
      setUploading(false);
    }
  }

  async function saveStatus() {
    setError("");
    setNotice("");
    try {
      const apiStatus =
        status === "releasing"
          ? ("releasing" as const)
          : (status as "releasing" | "hiatus" | "completed");
      const updatedWork = await updateWorkStatus(book.id, apiStatus, book.version);
      const mapped = ownedWorkToManuscript(updatedWork, chapters);
      setBook(mapped);
      setEdit(mapped);
      if (confirming && skipWarning) {
        try {
          await setStatusWarningPreference(status, true);
        } catch {
          /* optional */
        }
      }
      setNotice("Publication status updated successfully.");
      setModal("");
      await author.refresh();
    } catch (e) {
      setError((e as Error).message || "Could not update publication status.");
    }
  }

  async function chooseStatus() {
    if (status === book.status) {
      setModal("");
      return;
    }
    let skip = false;
    try {
      const prefs = await getStatusWarningPreferences();
      skip = Boolean(prefs[status]);
    } catch {
      /* Show the warning */
    }
    if (["completed", "hiatus"].includes(status) && !skip) {
      setConfirming(true);
    } else {
      await saveStatus();
    }
  }

  async function saveDetails() {
    setError("");
    setNotice("");
    try {
      validateBook({ ...book, ...edit, genres });

      let coverId = pendingCover?.assetId || book.coverId;
      if (pendingCover && !pendingCover.assetId) {
        setUploading(true);
        const uploaded = await uploadImage(pendingCover.file, "cover");
        coverId = uploaded.assetId;
        setPendingCover({ ...pendingCover, assetId: coverId });
      }

      let allTaxonomies = author.taxonomies;
      if (!allTaxonomies.length) {
        allTaxonomies = await getTaxonomies();
      }

      const genreIds = allTaxonomies
        .filter(
          (t) =>
            t.kind === "genre" &&
            genres.some(
              (g) => g.toLowerCase() === t.slug.toLowerCase() || g.toLowerCase() === t.name.toLowerCase(),
            ),
        )
        .map((t) => t.id);

      const warningIds = allTaxonomies
        .filter(
          (t) =>
            t.kind === "warning" &&
            (edit.warningTags || []).some(
              (w) => w.toLowerCase() === t.slug.toLowerCase() || w.toLowerCase() === t.name.toLowerCase(),
            ),
        )
        .map((t) => t.id);

      if (!genreIds.length && allTaxonomies.some((t) => t.kind === "genre")) {
        const firstGenre = allTaxonomies.find((t) => t.kind === "genre");
        if (firstGenre) genreIds.push(firstGenre.id);
      }

      const updated = await updateWorkDetails(book.id, {
        expectedVersion: book.version,
        title: edit.title.trim(),
        synopsis: edit.description.trim(),
        language: edit.language as WorkLanguage,
        coverId,
        genreIds,
        warningIds,
        declaredContentRating: (edit.declaredContentRating || "safe") as ContentRating,
      });

      const mapped = ownedWorkToManuscript(updated, chapters);
      setBook(mapped);
      setEdit(mapped);
      setPendingCover(null);
      setDirty(false);
      setNotice("Novel details saved successfully.");
      await author.refresh();
    } catch (e) {
      setError((e as Error).message || "Could not save details. Please check the story details.");
    } finally {
      setUploading(false);
    }
  }

  async function toggleVisibility() {
    setError("");
    setNotice("");
    const next =
      book.visibility === "public"
        ? ("hidden" as const)
        : ("public" as const);
    try {
      const updated = await updateWorkVisibility(book.id, next, book.version);
      const mapped = ownedWorkToManuscript(updated, chapters);
      setBook(mapped);
      setEdit(mapped);
      setNotice("Visibility updated successfully.");
      await author.refresh();
    } catch (e) {
      setError((e as Error).message || "Could not change visibility.");
    }
  }

  async function onDelete() {
    try {
      const key = crypto.randomUUID();
      await deleteWork(book.id, book.title, book.version, key);
      await author.refresh();
      router.push("/author?notice=deleted");
    } catch (e) {
      setError((e as Error).message || "Could not delete novel.");
    }
  }

  async function uploadChapters(file: File) {
    setImporting(true);
    setError("");
    setNotice("");
    try {
      const { importedCount, workVersion } = await importChapterArchive(book.id, book.version, file);
      setBook((current) => ({ ...current, version: workVersion }));
      setEdit((current) => ({ ...current, version: workVersion }));
      setChapterFilter(null);
      setChapterSearch("");
      await reloadChapters();
      setNotice(`${importedCount} ${importedCount === 1 ? "chapter" : "chapters"} imported as drafts.`);
      void author.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not import the ZIP file.");
    } finally {
      setImporting(false);
    }
  }

  async function publishSelected(schedule: boolean) {
    setError("");
    setNotice("");
    if (!selectedChapters.length) return;
    try {
      const items = selectedChapters.map((id) => {
        const c = chapters.find((x) => x.id === id);
        return { chapterId: id, expectedVersion: c?.version || 1 };
      });
      const key = crypto.randomUUID();
      if (schedule) {
        if (!publicationTime || Date.parse(publicationTime) <= Date.now()) {
          throw Error("Schedule a time in the future.");
        }
        await bulkScheduleChapters(
          book.id,
          {
            kind: "later",
            expectedWorkVersion: book.version,
            items,
            publishAt: new Date(publicationTime).toISOString(),
            acceptedGuidelines: true,
          },
          key,
        );
        setNotice("Selected chapters scheduled successfully.");
      } else {
        await bulkPublishChapters(
          book.id,
          {
            expectedWorkVersion: book.version,
            items,
            acceptedGuidelines: true,
          },
          key,
        );
        setNotice("Selected chapters published successfully.");
      }
      setSelectedChapters([]);
      setScheduleSelected(false);
      setPublicationTime("");
      await reloadChapters();
      await onRefresh();
    } catch (e) {
      setError((e as Error).message || "Could not publish selected chapters.");
    }
  }

  return (
    <>
      <Link className="studio-back" href="/author">
        <ArrowLeft size={15} />
        My novels
      </Link>
      <div className="studio-heading">
        <div>
          <h1>{book.title || "Untitled draft"}</h1>
          <div className="studio-book-meta">
            <Status book={book} />
            <span className="studio-visibility">
              {book.visibility === "private"
                ? "Private"
                : book.visibility === "public"
                  ? "Public"
                  : "Hidden"}
            </span>
            <span>
              {book.chapters.length}{" "}
              {book.chapters.length === 1 ? "chapter" : "chapters"}
            </span>
          </div>
        </div>
      </div>
      {notice && (
        <div role="status" className="studio-success">
          <p>{notice}</p>
        </div>
      )}
      <nav className="studio-tabs" aria-label="Novel tabs">
        {["Chapters", "Details"].map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={tab === name}
            className={`studio-tab ${tab === name ? "active" : ""}`}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </nav>
      {tab === "Chapters" ? (
        <ManageChaptersTab
          book={book}
          error={error}
          busy={busy}
          importing={importing}
          uploadChapters={uploadChapters}
          chapterFilter={chapterFilter}
          setChapterFilter={setChapterFilter}
          chapterSearch={chapterSearch}
          setChapterSearch={setChapterSearch}
          searchOpen={searchOpen}
          setSearchOpen={setSearchOpen}
          ascending={ascending}
          setAscending={setAscending}
          selectedChapters={selectedChapters}
          setSelectedChapters={setSelectedChapters}
          scheduleSelected={scheduleSelected}
          setScheduleSelected={setScheduleSelected}
          publicationTime={publicationTime}
          setPublicationTime={setPublicationTime}
          acceptGuidelines={acceptGuidelines}
          setAcceptGuidelines={setAcceptGuidelines}
          visibleChapters={visibleChapters}
          run={run}
          publishSelected={(sched) => void publishSelected(sched)}
        />
      ) : (
        <ManageDetailsTab
          book={book}
          edit={edit}
          patch={patch}
          genres={genres}
          setGenres={setGenres}
          setDirty={setDirty}
          error={error}
          setError={setError}
          busy={busy}
          run={run}
          saveDetails={saveDetails}
          setCoverOpen={setCoverOpen}
          uploading={uploading}
          filename={pendingCover?.file.name || ""}
          onChooseCover={chooseCover}
          onOpenStatusModal={() => {
            setStatus(book.status);
            setConfirming(false);
            setSkipWarning(false);
            setModal("status");
          }}
          onOpenDeleteModal={() => setModal("delete")}
          toggleVisibility={() => void toggleVisibility()}
        />
      )}
      <CoverLightbox
        open={coverOpen}
        onClose={() => setCoverOpen(false)}
        src={edit.cover || book.cover}
        title={edit.title || book.title}
      />
      <ManageNovelDialogs
        modal={modal}
        setModal={setModal}
        busy={busy}
        book={book}
        status={status}
        setStatus={setStatus}
        confirming={confirming}
        setConfirming={setConfirming}
        skipWarning={skipWarning}
        setSkipWarning={setSkipWarning}
        saveStatus={() => void saveStatus()}
        chooseStatus={() => void chooseStatus()}
        onDelete={() => void onDelete()}
        authorError={error}
        run={run}
        clearAuthorError={() => setError("")}
      />
    </>
  );
}
