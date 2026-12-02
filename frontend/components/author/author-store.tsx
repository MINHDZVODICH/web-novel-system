"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { accountId, useLocalAccount } from "@/lib/local-account";
import type { Book } from "@/lib/public-data";
import {
  chapterContent,
  type PublishedVersion,
  type ScheduledVersion,
} from "@/lib/chapter-versions";
import {
  getAuthorTerms,
  enableAuthorAccess,
  getTaxonomies,
  getOwnedWorks,
  getOwnedNovel,
} from "@/features/author/api";
import type { ChapterDraft, ChapterSummary } from "@/features/chapters/models";
import type {
  ContentRating,
  OwnedWork,
  StoryMedium,
  Taxonomy,
} from "@/features/author/models";
import { listOwnedChapters } from "@/features/chapters/api";
import { readLocalCover } from "@/features/media/cover";

export type Chapter = {
  id: string;
  number: number;
  title: string;
  body: string;
  state: "draft" | "published" | "scheduled" | "pending";
  notifyFollowers?: boolean;
  scheduledAt: string;
  publishedAt?: string;
  publishedTitle?: string;
  final?: boolean;
  notified?: boolean;
  updated: string;
  version?: number;
  publishedVersion?: PublishedVersion;
  scheduledVersion?: ScheduledVersion;
};

export type Manuscript = {
  id: string;
  owner: string;
  author: string;
  title: string;
  description: string;
  cover: string;
  coverId?: string;
  genres: string[];
  planned: number;
  language: string;
  visibility: "public" | "hidden" | "private";
  publicationVisibility?: "public" | "hidden";
  status: "draft" | "releasing" | "completed" | "hiatus";
  hidden?: boolean;
  locked?: boolean;
  duplicateTitle?: boolean;
  creationComplete?: boolean;
  warning: string;
  warningTags?: string[];
  chapters: Chapter[];
  created: string;
  updated: string;
  version: number;
  medium?: StoryMedium;
  type?: "novel";
  declaredContentRating?: ContentRating;
  contentRating?: ContentRating;
  canEditWork?: boolean;
  publishedChapterCount?: number;
};

export type AuthorData = { version: 1; enabled: string[]; books: Manuscript[] };

const empty = (): AuthorData => ({ version: 1, enabled: [], books: [] });

export const validCover = (v: unknown): v is string =>
  typeof v === "string" &&
  (v === "" ||
    /^\/assets\/[a-zA-Z0-9_./-]+$/.test(v) ||
    /^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/=]+$/.test(v) ||
    /^https?:\/\//.test(v)) &&
  v.length < 7_000_000;

export function ownedWorkToManuscript(
  work: OwnedWork,
  chapters: Chapter[] = [],
): Manuscript {
  const status =
    ((work.status as string) === "ongoing"
      ? "releasing"
      : work.status) as Manuscript["status"];
  const visibility =
    ((work.visibility as string) === "unlisted"
      ? "hidden"
      : work.visibility) as Manuscript["visibility"];

  if (work.medium !== "novel") {
    throw Error(`Unsupported medium: ${work.medium}`);
  }

  return {
    id: work.id,
    owner: work.owner?.id || "",
    author:
      work.authors[0]?.name ||
      work.owner?.displayName ||
      work.owner?.username ||
      "Author",
    title: work.title,
    description: work.synopsis,
    cover: work.coverUrl || "",
    coverId: work.coverId,
    genres: work.genres.map((g) => g.slug),
    planned: 20,
    language: work.language || "English",
    visibility,
    status,
    locked: Boolean(work.locked),
    warning: "",
    warningTags: work.warnings.map((w) => w.slug),
    chapters,
    created: work.createdAt,
    updated: work.updatedAt,
    version: work.version,
    medium: "novel",
    type: "novel",
    declaredContentRating: work.declaredContentRating,
    contentRating: work.contentRating,
    canEditWork: work.canEditWork,
    creationComplete: work.creationComplete,
    publishedChapterCount: work.publishedChapterCount,
  };
}

export function chapterSummaryToChapter(s: ChapterSummary): Chapter {
  return {
    id: s.id,
    number: s.number,
    title: s.title,
    body: "",
    state: s.state,
    scheduledAt: s.scheduledAt || "",
    publishedAt: s.publishedAt || undefined,
    updated: s.updatedAt,
    version: s.version,
  };
}

export function chapterDraftToChapter(
  draft: ChapterDraft,
  existingChapter?: Chapter,
): Chapter {
  const body =
    draft.draft?.content?.kind === "text" ? draft.draft.content.body : "";
  const title = draft.title || draft.draft?.title || "";

  // Draft content matches published revision only when revision IDs match AND state is "published".
  const matchesPublished =
    Boolean(draft.publishedRevisionId) &&
    draft.publishedRevisionId === draft.draftRevisionId &&
    draft.state === "published";

  let publishedVersion = existingChapter?.publishedVersion;
  if (matchesPublished) {
    publishedVersion = {
      number: draft.number,
      title,
      body,
      publishedAt: draft.publishedAt || draft.updatedAt,
    };
  }

  // Scheduled revision matches draft content only when scheduledRevisionId equals draftRevisionId AND state is "scheduled".
  const matchesScheduled =
    Boolean(draft.scheduledRevisionId) &&
    draft.scheduledRevisionId === draft.draftRevisionId &&
    draft.state === "scheduled";

  let scheduledVersion = existingChapter?.scheduledVersion;
  if (matchesScheduled && draft.scheduledAt) {
    scheduledVersion = {
      number: draft.number,
      title,
      body,
      publishAt: draft.scheduledAt,
      queuedAt: draft.updatedAt,
    };
  } else if (!draft.scheduledRevisionId) {
    scheduledVersion = undefined;
  }

  return {
    id: draft.id,
    number: draft.number,
    title,
    body,
    state: draft.state,
    scheduledAt: draft.scheduledAt || "",
    publishedAt: draft.publishedAt || existingChapter?.publishedAt,
    publishedTitle: matchesPublished ? title : existingChapter?.publishedTitle,
    updated: draft.updatedAt,
    version: draft.version,
    publishedVersion,
    scheduledVersion,
  };
}

export function publishedChapters(book: Manuscript) {
  return [...book.chapters]
    .filter(
      (c) =>
        Boolean(c.publishedVersion) ||
        Boolean(c.publishedAt) ||
        c.state === "published",
    )
    .map((c) => {
      if (c.publishedVersion) {
        return {
          ...c,
          title: c.publishedVersion.title,
          body: c.publishedVersion.body,
          state: "published" as const,
          updated: c.publishedVersion.publishedAt || c.updated,
        };
      }
      // Never leak uncommitted draft title/body when state !== "published".
      return {
        ...c,
        title:
          c.publishedTitle ??
          (c.state === "published" ? c.title : `Chapter ${c.number}`),
        body: c.state === "published" ? c.body : "",
        state: "published" as const,
        updated: c.publishedAt || c.updated,
      };
    })
    .sort((a, b) => a.number - b.number);
}

export function isPublic(book: Manuscript) {
  return (
    book.status !== "draft" &&
    !book.locked &&
    book.visibility === "public" &&
    publishedChapters(book).length > 0
  );
}

export function asBook(book: Manuscript): Book {
  const chapters = publishedChapters(book);
  return {
    id: 0,
    slug: book.id,
    title: book.title,
    medium: book.medium || "novel",
    image: book.cover,
    type: book.type || "novel",
    language: book.language || "English",
    rating: 0,
    views: "0",
    viewCount: 0,
    status: book.status,
    chapters: chapters.length,
    latestChapter: chapters.at(-1)?.number || null,
    year: new Date(book.created).getFullYear(),
    genres: book.genres,
    updated: book.updated,
  };
}

type AuthorContext = {
  data: AuthorData;
  ready: boolean;
  error: string;
  clearError: () => void;
  enabled: boolean;
  mine: Manuscript[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    hasNext: boolean;
    setPage: (page: number) => void;
  };
  taxonomies: Taxonomy[];
  taxonomiesLoading: boolean;
  taxonomiesError: string;
  enable: () => Promise<boolean>;
  refresh: (page?: number) => Promise<void>;
};

const Context = createContext<AuthorContext | null>(null);

type WorksSlice = {
  ownerId: string | null;
  items: OwnedWork[];
  total: number;
  hasNext: boolean;
  page: number;
  settled: boolean;
  error: string;
};

const emptySlice = (ownerId: string | null, settled: boolean): WorksSlice => ({
  ownerId,
  items: [],
  total: 0,
  hasNext: false,
  page: 1,
  settled,
  error: "",
});

export function AuthorProvider({ children }: { children: ReactNode }) {
  const { user, ready: sessionReady } = useLocalAccount();
  const limit = 100;
  const [worksSlice, setWorksSlice] = useState<WorksSlice>(() =>
    emptySlice(null, false),
  );
  const [taxonomies, setTaxonomies] = useState<Taxonomy[]>([]);
  const [taxonomiesLoading, setTaxonomiesLoading] = useState(true);
  const [taxonomiesError, setTaxonomiesError] = useState("");
  const [enabledOverride, setEnabledOverride] = useState<{
    ownerId: string;
    enabled: boolean;
  } | null>(null);

  const generationRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const pageRef = useRef(1);
  const userIdRef = useRef<string | null>(null);

  const currentUserId = sessionReady ? user?.id || null : null;
  userIdRef.current = currentUserId;

  const fetchTaxonomies = useCallback(async (signal?: AbortSignal) => {
    setTaxonomiesLoading(true);
    setTaxonomiesError("");
    try {
      const items = await getTaxonomies(signal);
      if (signal?.aborted) return;
      setTaxonomies(items);
    } catch (e) {
      if (signal?.aborted) return;
      setTaxonomies([]);
      setTaxonomiesError(
        (e as Error).message || "Failed to load taxonomies from server.",
      );
    } finally {
      if (!signal?.aborted) setTaxonomiesLoading(false);
    }
  }, []);

  // Stable page loader: does NOT depend on page state, so setPage(2) never retriggers user-reset effect.
  const loadWorksPage = useCallback(
    async (targetPage: number, targetUserId: string | null) => {
      abortRef.current?.abort();
      const currentGen = ++generationRef.current;

      if (!targetUserId) {
        abortRef.current = null;
        pageRef.current = 1;
        setWorksSlice(emptySlice(null, true));
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const result = await getOwnedWorks(
          { page: targetPage, limit },
          controller.signal,
        );
        if (
          controller.signal.aborted ||
          generationRef.current !== currentGen ||
          userIdRef.current !== targetUserId
        ) {
          return;
        }
        pageRef.current = targetPage;
        setWorksSlice({
          ownerId: targetUserId,
          items: result.items,
          total: result.total,
          hasNext: result.hasNext,
          page: targetPage,
          settled: true,
          error: "",
        });
      } catch (e) {
        if (
          controller.signal.aborted ||
          generationRef.current !== currentGen ||
          userIdRef.current !== targetUserId
        ) {
          return;
        }
        pageRef.current = targetPage;
        setWorksSlice({
          ownerId: targetUserId,
          items: [],
          total: 0,
          hasNext: false,
          page: targetPage,
          settled: true,
          error: (e as Error).message || "Could not load your stories.",
        });
      }
    },
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchTaxonomies(controller.signal);
    return () => controller.abort();
  }, [fetchTaxonomies]);

  useEffect(() => {
    if (!sessionReady) return;
    pageRef.current = 1;
    void loadWorksPage(1, currentUserId);
    return () => {
      abortRef.current?.abort();
    };
  }, [sessionReady, currentUserId, loadWorksPage]);

  const refresh = useCallback(
    async (targetPage?: number) => {
      if (!sessionReady) return;
      const nextPage = targetPage ?? pageRef.current;
      await loadWorksPage(nextPage, userIdRef.current);
    },
    [sessionReady, loadWorksPage],
  );

  // Derive visible slice synchronously against currentUserId so prior-user works never render for even 1 frame.
  const isMatchingOwner =
    currentUserId !== null && worksSlice.ownerId === currentUserId;
  const activeSlice = isMatchingOwner
    ? worksSlice
    : emptySlice(currentUserId, sessionReady && currentUserId === null);

  const canAuthorFromSession = Boolean(
    (user as unknown as { canAuthor?: boolean } | null)?.canAuthor,
  );
  const enabledState =
    currentUserId !== null &&
    (enabledOverride?.ownerId === currentUserId
      ? enabledOverride.enabled
      : canAuthorFromSession);

  const enable = async (): Promise<boolean> => {
    const uid = userIdRef.current;
    if (!uid) return false;
    try {
      const terms = await getAuthorTerms();
      await enableAuthorAccess(terms.version);
      if (userIdRef.current === uid) {
        setEnabledOverride({ ownerId: uid, enabled: true });
        await loadWorksPage(pageRef.current, uid);
      }
      return true;
    } catch (e) {
      if (userIdRef.current === uid) {
        setWorksSlice((prev) =>
          prev.ownerId === uid
            ? {
                ...prev,
                error:
                  (e as Error).message || "Could not enable author access.",
              }
            : {
                ...emptySlice(uid, true),
                error:
                  (e as Error).message || "Could not enable author access.",
              },
        );
      }
      return false;
    }
  };

  const mine: Manuscript[] = activeSlice.items.map((w) =>
    ownedWorkToManuscript(w),
  );

  const data: AuthorData = {
    version: 1,
    enabled: enabledState && user ? [accountId(user)] : [],
    books: mine,
  };

  return (
    <Context.Provider
      value={{
        data,
        ready: activeSlice.settled,
        error: activeSlice.error,
        enabled: enabledState,
        mine,
        pagination: {
          page: activeSlice.page,
          limit,
          total: activeSlice.total,
          hasNext: activeSlice.hasNext,
          setPage: (p) => void refresh(p),
        },
        taxonomies,
        taxonomiesLoading,
        taxonomiesError,
        enable,
        refresh,
        clearError: () =>
          setWorksSlice((prev) =>
            prev.error ? { ...prev, error: "" } : prev,
          ),
      }}
    >
      {children}
    </Context.Provider>
  );
}

export function useAuthor() {
  const value = useContext(Context);
  if (!value) throw Error("AuthorProvider is required");
  return value;
}

export function ownedBook(
  data: AuthorData,
  id: string,
  owner: string,
  allowLocked = false,
) {
  const book = data.books.find(
    (b) => b.id.toLowerCase() === id.toLowerCase() && (!owner || b.owner === owner || b.owner === ""),
  );
  if (!book)
    throw Error("This story is unavailable or belongs to another author.");
  if (book.locked && !allowLocked)
    throw Error(
      "This novel is locked for content review. Contact an administrator.",
    );
  return book;
}

export async function readCover(file: File): Promise<string> {
  const local = await readLocalCover(file);
  return local.previewDataUrl;
}

export function validateBook(book: Manuscript) {
  if (book.title.trim().length < 3 || book.title.length > 100)
    throw Error("Use a title of 3–100 characters.");
  if (book.description.trim().length < 30 || book.description.length > 500)
    throw Error("Write a synopsis of 30–500 characters.");
  if (!book.genres.length)
    throw Error("Choose at least one valid genre.");
  if (!book.cover && !book.coverId)
    throw Error("Choose a valid cover.");
  if (!book.language) throw Error("Choose a language.");
}

export function validateChapter(book: Manuscript, chapter: Chapter) {
  if (
    !Number.isInteger(chapter.number) ||
    chapter.number < 1 ||
    chapter.number > 200
  )
    throw Error("Chapter number must be between 1 and 200.");
  if (chapter.title.trim().length < 3 || chapter.title.length > 100)
    throw Error("Use a chapter title of 3–100 characters.");
  if (
    book.chapters.some(
      (c) =>
        c.id !== chapter.id &&
        [c, c.publishedVersion, c.scheduledVersion].some(
          (v) =>
            v &&
            (v.number === chapter.number ||
              v.title.trim().toLowerCase() ===
                chapter.title.trim().toLowerCase()),
        ),
    )
  )
    throw Error("That chapter number or title already exists.");
  if (chapter.body.trim().length < 300 || chapter.body.length > 50000)
    throw Error("Write 300–50,000 characters before publishing.");
  if (
    chapter.state === "scheduled" &&
    (!Number.isFinite(Date.parse(chapter.scheduledAt)) ||
      Date.parse(chapter.scheduledAt) <= Date.now())
  )
    throw Error("Schedule a time in the future.");
}

export function validateGenres(genres: string[]) {
  if (genres.length < 1)
    throw Error("Choose at least one valid genre.");
}

export function warningText(
  tags: readonly string[],
  taxonomies: readonly Taxonomy[] = [],
) {
  const labels = tags.map(
    (slug) =>
      taxonomies.find((t) => t.kind === "warning" && t.slug === slug)?.name.toLowerCase() ||
      slug.replace(/-/g, " "),
  );
  return labels.length
    ? `This novel contains ${labels.join(", ")}. Reader discretion is advised.`
    : "";
}
