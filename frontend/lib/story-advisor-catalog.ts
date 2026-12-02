export type AdvisorNovel = {
  key: string;
  slug: string;
  title: string;
  altTitles?: string[];
  image: string;
  authors: { name: string; slug: string }[];
  status: string;
  chapterCount: number | null;
  rating: number | null;
  genres: { slug: string; name: string }[];
  tags: { id: number; name: string; is_spoiler?: boolean }[];
  description: string;
  isNsfw: boolean;
  fetchedAt: string;
};

export type AdvisorFilters = {
  genres: string[];
  tags: number[];
  excludedGenres: string[];
  excludedTags: number[];
  status?: string;
  author?: string;
  maxChapters?: number;
  minChapters?: number;
  keywords: string[];
  unresolved: string[];
};

export type AdvisorEligibility = {
  allowNsfw: boolean;
  excludedGenres: string[];
  excludedTags: string[];
};

/**
 * Remove Vietnamese and Latin diacritics for insensitive text search.
 */
export function normalizeSearchText(text: string): string {
  return (text || '')
    .replace(/[đĐ]/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Validates and constructs an internal URL for a novel.
 * Prevents URL fabrication, protocol injection, or path traversal.
 */
export function buildNovelHref(novel: Pick<AdvisorNovel, 'slug'>): string {
  if (!novel || typeof novel.slug !== 'string' || !/^[a-z0-9-]+$/.test(novel.slug)) {
    throw new Error(`Invalid novel slug: ${novel?.slug}`);
  }
  return `/novels/${novel.slug}`;
}

/**
 * Normalizes a raw snapshot into a list of verified AdvisorNovel records.
 * Only genuine novel records are returned; nulls for rating/chapterCount are strictly preserved.
 */
export function normalizeAdvisorCatalog(snapshot: unknown): AdvisorNovel[] {
  if (!snapshot || typeof snapshot !== 'object') {
    return [];
  }

  const raw = snapshot as Record<string, unknown>;
  const rawDetails = raw.details && typeof raw.details === 'object' ? (raw.details as Record<string, unknown>) : null;
  const rawBooks = Array.isArray(raw.books) ? raw.books : [];

  const catalogMap = new Map<string, AdvisorNovel>();

  // If details exist (like chikari-novels.json), populate from details which has rich metadata
  if (rawDetails) {
    for (const [key, val] of Object.entries(rawDetails)) {
      if (!val || typeof val !== 'object') continue;
      const detail = val as Record<string, unknown>;

      const slug = typeof detail.slug === 'string' ? detail.slug.trim() : '';
      const title = typeof detail.title === 'string' ? detail.title.trim() : '';
      if (!slug || !title || !/^[a-z0-9-]+$/.test(slug)) continue;

      const novelKey = key.startsWith('novel:') ? key : `novel:${slug}`;

      // Image
      const image = typeof detail.image === 'string' ? detail.image : '';

      // Authors
      const authors: { name: string; slug: string }[] = [];
      if (Array.isArray(detail.authors)) {
        for (const author of detail.authors) {
          if (author && typeof author === 'object' && typeof author.name === 'string' && typeof author.slug === 'string') {
            authors.push({ name: author.name.trim(), slug: author.slug.trim() });
          }
        }
      }

      // Status
      const status = typeof detail.status === 'string' ? detail.status.trim() : 'unknown';

      // Chapter count: preserve null if missing/negative
      let chapterCount: number | null = null;
      if (typeof detail.chapterCount === 'number' && Number.isFinite(detail.chapterCount) && detail.chapterCount >= 0) {
        chapterCount = Math.floor(detail.chapterCount);
      } else if (typeof detail.chapters === 'number' && Number.isFinite(detail.chapters) && detail.chapters >= 0) {
        chapterCount = Math.floor(detail.chapters);
      }

      // Rating: preserve null. Do NOT treat adapter rating=0 as actual rating if sourceRating is null.
      let rating: number | null = null;
      if (detail.sourceRating !== undefined) {
        if (typeof detail.sourceRating === 'number' && Number.isFinite(detail.sourceRating) && detail.sourceRating > 0) {
          rating = detail.sourceRating;
        } else {
          rating = null;
        }
      } else if (typeof detail.rating === 'number' && Number.isFinite(detail.rating) && detail.rating > 0) {
        rating = detail.rating;
      }

      // Genres
      const genres: { slug: string; name: string }[] = [];
      if (Array.isArray(detail.genres)) {
        for (const genre of detail.genres) {
          if (typeof genre === 'string') {
            genres.push({ slug: genre.toLowerCase().trim(), name: genre.trim() });
          } else if (genre && typeof genre === 'object' && typeof genre.slug === 'string') {
            genres.push({
              slug: genre.slug.toLowerCase().trim(),
              name: typeof genre.name === 'string' ? genre.name.trim() : genre.slug,
            });
          }
        }
      }

      // Tags
      const tags: { id: number; name: string; is_spoiler?: boolean }[] = [];
      if (Array.isArray(detail.tags)) {
        for (const tag of detail.tags) {
          if (tag && typeof tag === 'object' && typeof tag.id === 'number' && typeof tag.name === 'string') {
            tags.push({
              id: tag.id,
              name: tag.name.trim(),
              is_spoiler: Boolean(tag.is_spoiler),
            });
          }
        }
      }

      // Alt titles
      const altTitles: string[] = [];
      if (Array.isArray(detail.altTitles)) {
        for (const alt of detail.altTitles) {
          if (typeof alt === 'string' && alt.trim()) {
            altTitles.push(alt.trim());
          }
        }
      }

      const description = typeof detail.description === 'string' ? detail.description.trim() : '';
      const isNsfw = Boolean(detail.isNsfw);
      const fetchedAt = typeof detail.fetchedAt === 'string' ? detail.fetchedAt : typeof raw.fetchedAt === 'string' ? raw.fetchedAt : '';

      catalogMap.set(novelKey, {
        key: novelKey,
        slug,
        title,
        altTitles,
        image,
        authors,
        status,
        chapterCount,
        rating,
        genres,
        tags,
        description,
        isNsfw,
        fetchedAt,
      });
    }
  } else {
    // If only books array is provided
    for (const item of rawBooks) {
      if (!item || typeof item !== 'object') continue;
      const b = item as Record<string, unknown>;
      const slug = typeof b.slug === 'string' ? b.slug.trim() : '';
      const title = typeof b.title === 'string' ? b.title.trim() : '';
      if (!slug || !title || !/^[a-z0-9-]+$/.test(slug)) continue;

      const medium = typeof b.medium === 'string' ? b.medium : typeof b.type === 'string' ? b.type : 'novel';
      if (medium !== 'novel') continue;

      const novelKey = `novel:${slug}`;
      const image = typeof b.image === 'string' ? b.image : '';
      const status = typeof b.status === 'string' ? b.status.trim() : 'unknown';
      const chapterCount = typeof b.chapters === 'number' && b.chapters >= 0 ? Math.floor(b.chapters) : null;
      const rating = typeof b.rating === 'number' && b.rating > 0 ? b.rating : null;
      const genres: { slug: string; name: string }[] = [];
      if (Array.isArray(b.genres)) {
        for (const g of b.genres) {
          if (typeof g === 'string') genres.push({ slug: g.toLowerCase().trim(), name: g });
        }
      }

      catalogMap.set(novelKey, {
        key: novelKey,
        slug,
        title,
        altTitles: [],
        image,
        authors: [],
        status,
        chapterCount,
        rating,
        genres,
        tags: [],
        description: '',
        isNsfw: false,
        fetchedAt: typeof raw.fetchedAt === 'string' ? raw.fetchedAt : '',
      });
    }
  }

  return Array.from(catalogMap.values());
}

/**
 * Checks whether a negative constraint (e.g. absence of a tag like Harem) can be positively verified.
 * Per spec: absence of a tag does NOT prove absence of the element in the novel.
 */
export function isNegativeConstraintVerified(
  novel: AdvisorNovel,
  field: 'tag' | 'genre',
  value: string | number
): { verified: boolean; hasEvidence: boolean } {
  if (field === 'tag') {
    const hasTag = novel.tags.some((t) => (typeof value === 'number' ? t.id === value : t.name.toLowerCase() === String(value).toLowerCase()));
    if (hasTag) {
      // It DOES have the tag, so the presence is verified
      return { verified: true, hasEvidence: true };
    }
    // Tag is absent: cannot verify that the novel is truly free of this element
    return { verified: false, hasEvidence: false };
  }

  if (field === 'genre') {
    const hasGenre = novel.genres.some((g) => g.slug.toLowerCase() === String(value).toLowerCase() || g.name.toLowerCase() === String(value).toLowerCase());
    if (hasGenre) {
      return { verified: true, hasEvidence: true };
    }
    return { verified: false, hasEvidence: false };
  }

  return { verified: false, hasEvidence: false };
}

/**
 * Finds matching novels by title or alias, prioritizing exact match over substring.
 * Accents are normalized for Vietnamese and international titles.
 * Flags ambiguity when multiple exact or strong matches exist.
 */
export function findMatchingNovelsByTitle(
  books: AdvisorNovel[],
  query: string
): { exactMatches: AdvisorNovel[]; partialMatches: AdvisorNovel[]; isAmbiguous: boolean } {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) {
    return { exactMatches: [], partialMatches: [], isAmbiguous: false };
  }

  const exactMatches: AdvisorNovel[] = [];
  const partialMatches: AdvisorNovel[] = [];

  for (const book of books) {
    const normTitle = normalizeSearchText(book.title);
    const normAlts = (book.altTitles || []).map(normalizeSearchText);

    if (normTitle === normQuery || normAlts.includes(normQuery)) {
      exactMatches.push(book);
    } else if (normTitle.includes(normQuery) || normAlts.some((alt) => alt.includes(normQuery))) {
      partialMatches.push(book);
    }
  }

  if (exactMatches.length > 1) {
    return { exactMatches, partialMatches, isAmbiguous: true };
  }

  if (exactMatches.length === 1) {
    return { exactMatches, partialMatches: [], isAmbiguous: false };
  }

  // No exact matches: check partial matches
  const isAmbiguous = partialMatches.length > 1;
  return { exactMatches: [], partialMatches, isAmbiguous };
}

/**
 * Finds up to 30 candidates matching hard filters, eligibility, and optional similarity.
 * Hard filters are strictly applied BEFORE capping candidates at 30.
 * Ties are broken stably using novel.key.
 */
export function findAdvisorCandidates(
  books: AdvisorNovel[],
  filters: AdvisorFilters,
  eligibility: AdvisorEligibility,
  similarTo?: string
): AdvisorNovel[] {
  // Step 1: Filter by eligibility
  const eligibleBooks = books.filter((book) => {
    if (!eligibility.allowNsfw && book.isNsfw) {
      return false;
    }
    if (eligibility.excludedGenres && eligibility.excludedGenres.length > 0) {
      if (book.genres.some((g) => eligibility.excludedGenres.includes(g.slug))) {
        return false;
      }
    }
    if (eligibility.excludedTags && eligibility.excludedTags.length > 0) {
      const excludedTagSet = new Set(eligibility.excludedTags.map((t) => t.toLowerCase()));
      if (book.tags.some((t) => excludedTagSet.has(String(t.id)) || excludedTagSet.has(t.name.toLowerCase()))) {
        return false;
      }
    }
    return true;
  });

  // Step 2: Identify reference novel if similarTo is provided
  let refNovel: AdvisorNovel | null = null;
  if (similarTo) {
    const targetKey = similarTo.startsWith('novel:') ? similarTo : `novel:${similarTo}`;
    refNovel = eligibleBooks.find((b) => b.key === targetKey || b.slug === similarTo) || null;
  }

  // Step 3: Apply hard filters from AdvisorFilters
  const filtered = eligibleBooks.filter((book) => {
    // If finding similar, do not include the reference book itself
    if (refNovel && book.key === refNovel.key) {
      return false;
    }

    // Excluded genres
    if (filters.excludedGenres && filters.excludedGenres.length > 0) {
      if (book.genres.some((g) => filters.excludedGenres.includes(g.slug))) {
        return false;
      }
    }

    // Excluded tags (definitely excluded if novel possesses the tag)
    if (filters.excludedTags && filters.excludedTags.length > 0) {
      if (book.tags.some((t) => filters.excludedTags.includes(t.id))) {
        return false;
      }
    }

    // Status filter
    if (filters.status) {
      const reqStatus = filters.status.toLowerCase().trim();
      if (book.status.toLowerCase().trim() !== reqStatus) {
        return false;
      }
    }

    // Author filter
    if (filters.author) {
      const reqAuthor = normalizeSearchText(filters.author);
      const authorMatch = book.authors.some(
        (a) => normalizeSearchText(a.name) === reqAuthor || normalizeSearchText(a.slug) === reqAuthor
      );
      if (!authorMatch) {
        return false;
      }
    }

    // Chapter range filters
    if (filters.minChapters !== undefined && filters.minChapters > 0) {
      if (book.chapterCount === null || book.chapterCount < filters.minChapters) {
        return false;
      }
    }
    if (filters.maxChapters !== undefined && filters.maxChapters > 0) {
      if (book.chapterCount === null || book.chapterCount > filters.maxChapters) {
        return false;
      }
    }

    // Required genres
    if (filters.genres && filters.genres.length > 0) {
      const bookGenres = new Set(book.genres.map((g) => g.slug.toLowerCase()));
      const hasAllGenres = filters.genres.every((req) => bookGenres.has(req.toLowerCase()));
      if (!hasAllGenres) {
        return false;
      }
    }

    // Required tags
    if (filters.tags && filters.tags.length > 0) {
      const bookTagIds = new Set(book.tags.map((t) => t.id));
      const hasAllTags = filters.tags.every((tagId) => bookTagIds.has(tagId));
      if (!hasAllTags) {
        return false;
      }
    }

    // Keywords filter
    if (filters.keywords && filters.keywords.length > 0) {
      const searchable = normalizeSearchText(
        `${book.title} ${book.description} ${book.genres.map((g) => g.name).join(' ')} ${book.tags.map((t) => t.name).join(' ')}`
      );
      const matchesAllKeywords = filters.keywords.every((kw) => searchable.includes(normalizeSearchText(kw)));
      if (!matchesAllKeywords) {
        return false;
      }
    }

    return true;
  });

  // Step 4: Deterministic scoring and sorting
  const scored = filtered.map((book) => {
    let score = 0;

    if (refNovel) {
      // Jaccard similarity based on tags and genres
      const refTags = new Set(refNovel.tags.map((t) => t.id));
      const refGenres = new Set(refNovel.genres.map((g) => g.slug));

      let sharedTags = 0;
      for (const t of book.tags) {
        if (refTags.has(t.id)) sharedTags++;
      }

      let sharedGenres = 0;
      for (const g of book.genres) {
        if (refGenres.has(g.slug)) sharedGenres++;
      }

      score = sharedTags * 2 + sharedGenres * 3;
    }

    return { book, score };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    // Stable tie-break by key
    return a.book.key.localeCompare(b.book.key);
  });

  // Step 5: Cap at 30 candidates
  return scored.slice(0, 30).map((s) => s.book);
}
