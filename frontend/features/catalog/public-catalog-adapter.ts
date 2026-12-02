import type { AdvisorNovel } from "@/lib/story-advisor-catalog";
import { apiRequest } from "@/shared/api/client";
import type { Book, BookDetail, Medium, ReaderChapter } from "@/lib/public-data";
import type { Series } from "@/lib/catalog";

export interface PublicWorkTaxonomy {
  id: string;
  kind: string;
  slug: string;
  name: string;
  minimumContentRating?: string;
}

export interface PublicWorkAuthor {
  id: string;
  slug: string;
  name: string;
  bio: string | null;
  userId: string;
  canFollow: boolean;
  publishedWorks: number;
  publishedChapters: number;
}

export interface PublicWork {
  id: string; // Canonical work UUID
  slug: string;
  title: string;
  synopsis: string | null;
  medium: Medium;
  type: string;
  language?: string;
  releaseYear: number | null;
  status: string;
  contentRating: string;
  publishedChapterCount: number;
  firstPublishedAt: string | null;
  createdAt: string;
  updatedAt: string | null;
  coverUrl: string | null;
  genres: PublicWorkTaxonomy[];
  tags: PublicWorkTaxonomy[];
  warnings: PublicWorkTaxonomy[];
  owner: {
    id: string;
    username: string;
    displayName: string;
    penName: string | null;
    bio: string | null;
    avatarUrl: string | null;
    bannerUrl: string | null;
    statistics: { publishedWorks: number; publishedChapters: number };
  };
  authors: PublicWorkAuthor[];
  rating: number | null;
  ratingCount: number;
  bookmarkCount: number;
  viewCount: number;
}

export interface PublicChapterSummary {
  id: string; // Canonical chapter UUID
  workId: string;
  number: number;
  title: string;
  publishedAt: string;
}

export interface PublicChapterRead {
  id: string;
  workId: string;
  number: number;
  title: string;
  medium: Medium;
  publishedAt: string;
  contentMode: "safe" | "all";
  pages?: string[];
  body?: string;
}

export function getApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    return "";
  }
  return process.env.API_INTERNAL_BASE_URL || "http://127.0.0.1:4000";
}

export const universalFetcher: typeof fetch = (input, init) => {
  const url = typeof input === "string" ? `${getApiBaseUrl()}${input}` : input;
  return fetch(url, init);
};

export function stableNumericId(uuid: string): number {
  let hash = 0;
  for (let i = 0; i < uuid.length; i++) {
    hash = ((hash << 5) - hash + uuid.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) || 1;
}

export function formatCompactNumber(value: number): string {
  if (value >= 1000000) return `${(value / 1000000).toFixed(1)}M`;
  if (value >= 1000) return `${(value / 1000).toFixed(1)}K`;
  return String(value);
}

export function normalizeMediaUrl(url: string | null | undefined): string {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    if (
      parsed.hostname === "media.novelverse.local" &&
      parsed.pathname.startsWith("/assets/")
    ) {
      return parsed.pathname;
    }
    if (parsed.pathname.startsWith("/api/v1/media/local-files/")) {
      return `${parsed.pathname}${parsed.search}`;
    }
  } catch {
    // Relative path
  }
  return url;
}

export function publicWorkToBook(work: PublicWork): Book {
  if (work.medium !== "novel") {
    throw new Error("Only novel works are supported");
  }
  return {
    id: stableNumericId(work.id),
    workId: work.id,
    slug: work.slug,
    title: work.title,
    medium: work.medium,
    image: normalizeMediaUrl(work.coverUrl),
    type: work.type || work.medium,
    language: work.language,
    rating: work.rating ?? 0,
    views: formatCompactNumber(work.viewCount),
    viewCount: work.viewCount,
    status: work.status,
    chapters: work.publishedChapterCount,
    latestChapter: work.publishedChapterCount,
    year: work.releaseYear,
    genres: work.genres.map((g) => g.slug),
    updated: work.updatedAt || work.createdAt,
  };
}

export function publicWorkToSeries(work: PublicWork): Series {
  if (work.medium !== "novel") {
    throw new Error("Only novel works are supported");
  }
  return {
    slug: work.slug,
    title: work.title,
    image: normalizeMediaUrl(work.coverUrl),
    type: work.type || work.medium,
    rating: work.rating ?? 0,
    views: formatCompactNumber(work.viewCount),
    status: work.status,
    chapters: work.publishedChapterCount,
    latestChapter: work.publishedChapterCount,
    medium: work.medium,
  };
}

export function publicWorkToBookDetail(
  work: PublicWork,
  chapters: PublicChapterSummary[] = [],
): BookDetail {
  if (work.medium !== "novel") {
    throw new Error("Only novel works are supported");
  }
  const book = publicWorkToBook(work);
  return {
    ...book,
    chapterCount: work.publishedChapterCount,
    banner: normalizeMediaUrl(work.coverUrl),
    description: work.synopsis || "",
    authors: work.authors.map((a) => ({
      name: a.name,
      slug: a.slug,
      role: "author",
    })),
    tags: work.tags.map((t, idx) => ({
      id: idx + 1,
      name: t.name,
    })),
    genres: work.genres.map((g) => ({
      slug: g.slug,
      name: g.name,
    })),
    altTitles: [],
    ratingCount: work.ratingCount,
    bookmarkCount: work.bookmarkCount,
    chapters: chapters.map((c) => ({
      id: c.id,
      number: c.number,
      title: c.title,
      created: c.publishedAt,
    })),
    reviews: [],
    comments: [],
  };
}

export function publicChapterToReaderChapter(
  work: PublicWork,
  chapter: PublicChapterRead,
  allChapters: PublicChapterSummary[] = [],
): ReaderChapter {
  if (work.medium !== "novel") {
    throw new Error("Only novel works are supported");
  }
  const sorted = [...allChapters].sort((a, b) => a.number - b.number);
  const currentIndex = sorted.findIndex((c) => c.number === chapter.number);
  const prevChapter = currentIndex > 0 ? sorted[currentIndex - 1] : null;
  const nextChapter =
    currentIndex >= 0 && currentIndex < sorted.length - 1
      ? sorted[currentIndex + 1]
      : null;

  const paragraphs = chapter.body
    ? chapter.body
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
    : [];

  const normalizedPages = (chapter.pages || [])
    .map(normalizeMediaUrl)
    .filter(Boolean);

  return {
    workId: work.id,
    chapterId: chapter.id,
    medium: work.medium,
    slug: work.slug,
    seriesTitle: work.title,
    title: chapter.title,
    number: chapter.number,
    prev: prevChapter ? prevChapter.number : null,
    next: nextChapter ? nextChapter.number : null,
    latest: work.publishedChapterCount,
    pages: normalizedPages,
    pageCount: normalizedPages.length,
    preview: false,
    referenceLayout: false,
    paragraphs,
    comments: [],
  };
}

export async function fetchPublicWork(
  medium: string,
  slug: string,
  contentMode: "safe" | "all" = "safe",
): Promise<PublicWork | null> {
  if (medium !== "novel") {
    return null;
  }
  try {
    const res = await apiRequest<PublicWork>(
      `/catalog/works/${encodeURIComponent(medium)}/${encodeURIComponent(slug)}`,
      { query: { contentMode }, fetcher: universalFetcher },
    );
    return res.data;
  } catch (err: any) {
    if (err?.status === 404 || err?.code === "WORK_404") {
      return null;
    }
    throw err;
  }
}

export async function fetchPublicChapters(
  workId: string,
): Promise<PublicChapterSummary[]> {
  const chapters: PublicChapterSummary[] = [];
  for (let page = 1; ; page++) {
    const { data, meta } = await apiRequest<PublicChapterSummary[]>(
      `/works/${encodeURIComponent(workId)}/chapters`,
      { query: { limit: 100, page, direction: "asc" }, fetcher: universalFetcher },
    );
    chapters.push(...data);
    if (!meta.hasNext || data.length === 0) return chapters;
  }
}

export interface SearchWorksParams {
  q?: string;
  authorUsername?: string;
  authorSlug?: string;
  signal?: AbortSignal;
  medium?: Medium;
  genreId?: string[];
  tagId?: string[];
  type?: string[];
  status?: string[];
  language?: string[];
  year?: number;
  minChapters?: number;
  sort?:
    | "trending"
    | "popularity"
    | "top_rated"
    | "updated"
    | "added"
    | "most_bookmarked"
    | "random"
    | "bingeable";
  contentMode?: "safe" | "all";
  page?: number;
  limit?: number;
}

export async function searchPublicWorks(params: SearchWorksParams): Promise<{
  items: PublicWork[];
  total: number;
  page: number;
  limit: number;
  hasNext: boolean;
}> {
  const query: Record<string, string | number | boolean | readonly string[] | undefined> = {
    medium: "novel", // Enforce novel-only
  };
  if (params.q) query.q = params.q;
  if (params.authorUsername) query.authorUsername = params.authorUsername;
  if (params.authorSlug) query.authorSlug = params.authorSlug;
  if (params.genreId?.length) query.genreId = params.genreId;
  if (params.tagId?.length) query.tagId = params.tagId;
  if (params.type?.length) query.type = params.type;
  if (params.status?.length) query.status = params.status;
  if (params.language?.length) query.language = params.language;
  if (params.year !== undefined) query.year = params.year;
  if (params.minChapters !== undefined) query.minChapters = params.minChapters;
  if (params.sort) query.sort = params.sort;
  if (params.contentMode) query.contentMode = params.contentMode;
  if (params.page !== undefined) query.page = params.page;
  if (params.limit !== undefined) query.limit = params.limit;

  const res = await apiRequest<PublicWork[]>("/works", {
    query,
    signal: params.signal,
    fetcher: universalFetcher,
  });

  return {
    items: res.data.filter(w => w.medium === "novel"), // Double check
    total: Number(res.meta?.total ?? res.data.length),
    page: Number(res.meta?.page ?? 1),
    limit: Number(res.meta?.limit ?? 36),
    hasNext: Boolean(res.meta?.hasNext),
  };
}

export type RankingBoardEndpoint = "readers" | "authors" | "works";
export type RankingPeriodParam = "day" | "week" | "last_month";

export interface RankingPersonItem {
  id: string;
  rank: number;
  score: string;
  kind: "person";
  metric: "readerCompletedChapters" | "authorViews";
  username: string;
  name: string;
  avatarUrl: string | null;
  href: string;
}

export interface RankingWorkItem {
  id: string;
  rank: number;
  score: string;
  kind: "series";
  metric: "workViews";
  name: string;
  medium: Medium;
  slug: string;
  coverUrl: string | null;
  href: string;
  author: {
    id: string;
    name: string;
    href: string;
  } | null;
}

export type RankingEntryDto = RankingPersonItem | RankingWorkItem;

export interface RankingPageResult {
  topEntry: RankingEntryDto | null;
  items: RankingEntryDto[];
  meta: {
    board: RankingBoardEndpoint;
    period: RankingPeriodParam;
    state: "ready" | "empty" | "insufficient_data";
    availableFrom?: string;
    snapshot: string;
    nextCursor: string | null;
    hasNext: boolean;
    total: number;
  };
}

export async function fetchTaxonomies(
  kind?: "genre" | "tag" | "warning",
): Promise<PublicWorkTaxonomy[]> {
  const all: PublicWorkTaxonomy[] = [];
  let page = 1;
  while (page <= 15) {
    const res = await apiRequest<PublicWorkTaxonomy[]>("/taxonomies", {
      query: { ...(kind ? { kind } : {}), page, limit: 100 },
      fetcher: universalFetcher,
    });
    all.push(...res.data);
    if (!res.meta?.hasNext || res.data.length === 0) break;
    page++;
  }
  return all;
}

export async function fetchRankings(
  board: RankingBoardEndpoint,
  params: {
    period: RankingPeriodParam;
    q?: string;
    limit?: number;
    snapshot?: string;
    cursor?: string;
    contentMode?: "safe" | "all";
    signal?: AbortSignal;
  },
): Promise<RankingPageResult> {
  const query: Record<string, string | number | boolean | readonly string[] | undefined> = {
    period: params.period,
    limit: params.limit ?? 40,
  };
  if (params.q) query.q = params.q;
  if (params.snapshot) query.snapshot = params.snapshot;
  if (params.cursor) query.cursor = params.cursor;
  if (board === "works") {
    query.contentMode = params.contentMode ?? "safe";
  }
  const res = await apiRequest<{
    topEntry: RankingEntryDto | null;
    items: RankingEntryDto[];
  }>(`/rankings/${board}`, {
    query,
    signal: params.signal,
    fetcher: universalFetcher,
  });
  return {
    topEntry: res.data.topEntry,
    items: res.data.items,
    meta: res.meta as unknown as RankingPageResult["meta"],
  };
}

export function publicWorkToAdvisorNovel(work: PublicWork): AdvisorNovel {
  return {
    key: `${work.medium}:${work.slug}`,
    slug: work.slug,
    title: work.title,
    altTitles: [],
    image: normalizeMediaUrl(work.coverUrl),
    authors: work.authors.map((a) => ({ name: a.name, slug: a.slug })),
    status: work.status,
    chapterCount: work.publishedChapterCount,
    rating: work.rating,
    genres: work.genres.map((g) => ({ slug: g.slug, name: g.name })),
    tags: work.tags.map((t, idx) => ({
      id: stableNumericId(t.id) || idx + 1,
      name: t.name,
    })),
    description: work.synopsis || "",
    isNsfw: work.contentRating !== "safe",
    fetchedAt: work.updatedAt || work.createdAt,
  };
}
