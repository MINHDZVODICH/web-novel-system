import { test, expect } from '@playwright/test';
import realSnapshot from '../data/public/chikari/chikari-novels.json';
import {
  normalizeAdvisorCatalog,
  findAdvisorCandidates,
  findMatchingNovelsByTitle,
  isNegativeConstraintVerified,
  buildNovelHref,
  type AdvisorNovel,
  type AdvisorFilters,
  type AdvisorEligibility,
} from '../lib/story-advisor-catalog';
import {
  parseAdvisorIntent,
  applyFilterPatch,
  createAdvisorDecoder,
  buildAdvisorContext,
  type AdvisorVocabulary,
  type AdvisorRecord,
} from '../lib/story-advisor-protocol';

test.describe('Task 1: Advisor Catalog normalization and candidate search', () => {
  test('normalizes real snapshot into exactly 100 unique AdvisorNovel entries with preserved nulls', () => {
    const catalog = normalizeAdvisorCatalog(realSnapshot);
    expect(catalog.length).toBe(100);

    const keys = new Set(catalog.map((novel) => novel.key));
    expect(keys.size).toBe(100);

    for (const novel of catalog) {
      expect(novel.key).toMatch(/^novel:[a-z0-9-]+$/);
      expect(novel.slug).toBeTruthy();
      expect(novel.title).toBeTruthy();
      expect(novel.image).toMatch(/^\/assets\/chikari-novels\/\d+\.webp$/);
      expect(Array.isArray(novel.authors)).toBe(true);
      expect(novel.authors.length).toBeGreaterThan(0);
      expect(typeof novel.status).toBe('string');
      expect(Array.isArray(novel.genres)).toBe(true);
      expect(Array.isArray(novel.tags)).toBe(true);
      expect(typeof novel.isNsfw).toBe('boolean');
      expect(novel.fetchedAt).toBeTruthy();
    }

    // Preserving null rating (e.g. gravity-mage-with-level-up-system has sourceRating null, adapter rating 0)
    const gravityMage = catalog.find((novel) => novel.slug === 'gravity-mage-with-level-up-system');
    expect(gravityMage).toBeDefined();
    expect(gravityMage?.rating).toBeNull();

    // Lord of the Mysteries has valid sourceRating
    const lotm = catalog.find((novel) => novel.slug === 'lord-of-the-mysteries');
    expect(lotm).toBeDefined();
    expect(lotm?.rating).toBe(9.6);
    expect(lotm?.chapterCount).toBe(1432);
  });

  test('invalid or corrupted snapshots do not fabricate synthetic data', () => {
    expect(normalizeAdvisorCatalog(null)).toEqual([]);
    expect(normalizeAdvisorCatalog(undefined)).toEqual([]);
    expect(normalizeAdvisorCatalog({})).toEqual([]);
    expect(normalizeAdvisorCatalog({ books: 'not an array' })).toEqual([]);

    // Corrupted book items without required slug/title
    const badData = {
      books: [
        { id: 999, title: '' },
        { id: 1000, slug: 'missing-title' },
      ],
      details: {},
    };
    expect(normalizeAdvisorCatalog(badData)).toEqual([]);
  });

  test('buildNovelHref constructs safe internal route from verified slug', () => {
    expect(buildNovelHref({ slug: 'shadow-slave' })).toBe('/novels/shadow-slave');
    expect(buildNovelHref({ slug: 'lord-of-the-mysteries' })).toBe('/novels/lord-of-the-mysteries');
    expect(() => buildNovelHref({ slug: 'javascript:alert(1)' } as any)).toThrow();
    expect(() => buildNovelHref({ slug: '../evil' } as any)).toThrow();
  });

  test('novel eligibility filter excludes NSFW, excluded genres and excluded tags', () => {
    const catalog = normalizeAdvisorCatalog(realSnapshot);

    const baseEligibility: AdvisorEligibility = {
      allowNsfw: true,
      excludedGenres: [],
      excludedTags: [],
    };

    // Filter out NSFW
    const noNsfwEligibility: AdvisorEligibility = {
      ...baseEligibility,
      allowNsfw: false,
    };
    const withoutNsfw = findAdvisorCandidates(catalog, { genres: [], tags: [], excludedGenres: [], excludedTags: [], keywords: [], unresolved: [] }, noNsfwEligibility);
    expect(withoutNsfw.every((book) => !book.isNsfw)).toBe(true);

    // Filter out genre 'horror'
    const noHorrorEligibility: AdvisorEligibility = {
      ...baseEligibility,
      excludedGenres: ['horror'],
    };
    const withoutHorror = findAdvisorCandidates(catalog, { genres: [], tags: [], excludedGenres: [], excludedTags: [], keywords: [], unresolved: [] }, noHorrorEligibility);
    expect(withoutHorror.every((book) => !book.genres.some((g) => g.slug === 'horror'))).toBe(true);

    // Filter out tag id 419 (Anti-Hero)
    const noAntiHeroEligibility: AdvisorEligibility = {
      ...baseEligibility,
      excludedTags: ['419'],
    };
    const withoutAntiHero = findAdvisorCandidates(catalog, { genres: [], tags: [], excludedGenres: [], excludedTags: [], keywords: [], unresolved: [] }, noAntiHeroEligibility);
    expect(withoutAntiHero.every((book) => !book.tags.some((t) => t.id === 419 || t.name === 'Anti-Hero'))).toBe(true);
  });

  test('status, author, and min/max chapters hard filtering', () => {
    const catalog = normalizeAdvisorCatalog(realSnapshot);
    const defaultEligibility: AdvisorEligibility = {
      allowNsfw: true,
      excludedGenres: [],
      excludedTags: [],
    };

    // Completed status
    const completedResults = findAdvisorCandidates(
      catalog,
      {
        genres: [],
        tags: [],
        excludedGenres: [],
        excludedTags: [],
        status: 'completed',
        keywords: [],
        unresolved: [],
      },
      defaultEligibility
    );
    expect(completedResults.length).toBeGreaterThan(0);
    expect(completedResults.every((b) => b.status === 'completed')).toBe(true);

    // Author "Cerim"
    const cerimResults = findAdvisorCandidates(
      catalog,
      {
        genres: [],
        tags: [],
        excludedGenres: [],
        excludedTags: [],
        author: 'Cerim',
        keywords: [],
        unresolved: [],
      },
      defaultEligibility
    );
    expect(cerimResults.length).toBe(1);
    expect(cerimResults[0].slug).toBe('weapons-of-mass-destruction');

    // Chapters range: minChapters 3000
    const longNovels = findAdvisorCandidates(
      catalog,
      {
        genres: [],
        tags: [],
        excludedGenres: [],
        excludedTags: [],
        minChapters: 3000,
        keywords: [],
        unresolved: [],
      },
      defaultEligibility
    );
    expect(longNovels.length).toBeGreaterThan(0);
    expect(longNovels.every((b) => b.chapterCount !== null && b.chapterCount >= 3000)).toBe(true);
  });

  test('title matching handles exact match prioritization, accents and ambiguity detection', () => {
    const catalog = normalizeAdvisorCatalog(realSnapshot);

    // Exact title vs substring
    const exactQuery = 'Shadow Slave';
    const matchResult = findMatchingNovelsByTitle(catalog, exactQuery);
    expect(matchResult.exactMatches.length).toBe(1);
    expect(matchResult.exactMatches[0].title).toBe('Shadow Slave');
    expect(matchResult.isAmbiguous).toBe(false);

    // Diacritics / Vietnamese accents insensitive title search
    // Testing with custom fixture containing accents and aliases
    const mockBooks: AdvisorNovel[] = [
      {
        key: 'novel:dau-la-dai-luc',
        slug: 'dau-la-dai-luc',
        title: 'Đấu La Đại Lục',
        altTitles: ['Soul Land', 'Douluo Dalu'],
        image: '/assets/chikari-novels/1.webp',
        authors: [{ name: 'Đường Gia Tam Thiếu', slug: 'duong-gia-tam-thieu' }],
        status: 'completed',
        chapterCount: 300,
        rating: 9.0,
        genres: [{ slug: 'fantasy', name: 'Fantasy' }],
        tags: [{ id: 1, name: 'Martial Arts' }],
        description: 'Đấu La Thế Giới',
        isNsfw: false,
        fetchedAt: '2026-11-09T00:00:00Z',
      },
      {
        key: 'novel:dau-la-dai-luc-2',
        slug: 'dau-la-dai-luc-2',
        title: 'Đấu La Đại Lục 2',
        altTitles: ['Soul Land II'],
        image: '/assets/chikari-novels/2.webp',
        authors: [{ name: 'Đường Gia Tam Thiếu', slug: 'duong-gia-tam-thieu' }],
        status: 'releasing',
        chapterCount: 500,
        rating: 8.5,
        genres: [{ slug: 'fantasy', name: 'Fantasy' }],
        tags: [{ id: 1, name: 'Martial Arts' }],
        description: 'Tuyệt Thế Đường Môn',
        isNsfw: false,
        fetchedAt: '2026-11-09T00:00:00Z',
      },
    ];

    // Searching 'dau la dai luc' without accents matches 'Đấu La Đại Lục'
    const accentedMatch = findMatchingNovelsByTitle(mockBooks, 'dau la dai luc');
    expect(accentedMatch.exactMatches.length).toBe(1);
    expect(accentedMatch.exactMatches[0].slug).toBe('dau-la-dai-luc');

    // Searching alias 'Soul Land' matches 'Đấu La Đại Lục'
    const aliasMatch = findMatchingNovelsByTitle(mockBooks, 'Soul Land');
    expect(aliasMatch.exactMatches.length).toBe(1);
    expect(aliasMatch.exactMatches[0].slug).toBe('dau-la-dai-luc');

    // Ambiguous query matching multiple exact or equal-strength candidates
    const duplicateBooks: AdvisorNovel[] = [
      {
        ...mockBooks[0],
        key: 'novel:dup-1',
        slug: 'dup-1',
        title: 'Legend',
      },
      {
        ...mockBooks[1],
        key: 'novel:dup-2',
        slug: 'dup-2',
        title: 'Legend',
      },
    ];
    const ambiguousMatch = findMatchingNovelsByTitle(duplicateBooks, 'Legend');
    expect(ambiguousMatch.exactMatches.length).toBe(2);
    expect(ambiguousMatch.isAmbiguous).toBe(true);
  });

  test('negative filter (không harem) is unverified when tag is absent and not claimed as verified evidence', () => {
    const catalog = normalizeAdvisorCatalog(realSnapshot);
    const lotm = catalog.find((novel) => novel.slug === 'lord-of-the-mysteries')!;
    expect(lotm).toBeDefined();

    // Check if lotm has tag 20 (Harem)
    const hasHarem = lotm.tags.some((t) => t.id === 20 || t.name.toLowerCase() === 'harem');
    expect(hasHarem).toBe(false);

    // Absense of tag does NOT prove absence of harem
    const check = isNegativeConstraintVerified(lotm, 'tag', 20);
    expect(check.verified).toBe(false);
    expect(check.hasEvidence).toBe(false);
  });

  test('applies hard filters before capping at 30 candidates and breaks ties deterministically by key', () => {
    const catalog = normalizeAdvisorCatalog(realSnapshot);
    const defaultEligibility: AdvisorEligibility = {
      allowNsfw: true,
      excludedGenres: [],
      excludedTags: [],
    };

    // Filter by fantasy genre (more than 30 novels exist)
    const candidates = findAdvisorCandidates(
      catalog,
      {
        genres: ['fantasy'],
        tags: [],
        excludedGenres: [],
        excludedTags: [],
        keywords: [],
        unresolved: [],
      },
      defaultEligibility
    );

    expect(candidates.length).toBeLessThanOrEqual(30);
    expect(candidates.every((c) => c.genres.some((g) => g.slug === 'fantasy'))).toBe(true);

    // Stability: calling twice produces identical sequence
    const candidatesSecond = findAdvisorCandidates(
      catalog,
      {
        genres: ['fantasy'],
        tags: [],
        excludedGenres: [],
        excludedTags: [],
        keywords: [],
        unresolved: [],
      },
      defaultEligibility
    );
    expect(candidates.map((c) => c.key)).toEqual(candidatesSecond.map((c) => c.key));

    // Similarity ranking when similarTo is provided
    const similarCandidates = findAdvisorCandidates(
      catalog,
      {
        genres: [],
        tags: [],
        excludedGenres: [],
        excludedTags: [],
        keywords: [],
        unresolved: [],
      },
      defaultEligibility,
      'novel:lord-of-the-mysteries'
    );
    expect(similarCandidates.length).toBeLessThanOrEqual(30);
    // Does not include the reference book itself in suggestions
    expect(similarCandidates.some((c) => c.slug === 'lord-of-the-mysteries')).toBe(false);
  });
});

test.describe('Task 2: Intent, record protocol and context budget', () => {
  const vocabulary: AdvisorVocabulary = {
    genres: [
      { slug: 'action', name: 'Action' },
      { slug: 'fantasy', name: 'Fantasy' },
      { slug: 'mystery', name: 'Mystery' },
    ],
    tags: [
      { id: 419, name: 'Anti-Hero' },
      { id: 1093, name: 'Calm Protagonist' },
      { id: 20, name: 'Harem' },
    ],
    authors: ['Cerim', 'Cuttlefish That Loves Diving'],
    statuses: ['completed', 'releasing', 'on_hold'],
  };

  test('parseAdvisorIntent validates action, criteria, numbers and unrecognized criteria', () => {
    // Valid search intent
    const validRaw = {
      action: 'search',
      language: 'vi',
      filterPatch: {
        set: {
          genres: ['fantasy'],
          tags: [419],
          status: 'completed',
          minChapters: 500,
          maxChapters: 2000,
        },
      },
      unresolved: [],
    };
    const intent = parseAdvisorIntent(validRaw, vocabulary);
    expect(intent.action).toBe('search');
    expect(intent.language).toBe('vi');
    expect(intent.filterPatch.set?.genres).toEqual(['fantasy']);
    expect(intent.filterPatch.set?.tags).toEqual([419]);
    expect(intent.filterPatch.set?.minChapters).toBe(500);

    // Negative numbers and NaN are rejected or sanitized
    const invalidNumbers = {
      action: 'search',
      filterPatch: {
        set: {
          minChapters: -10,
          maxChapters: NaN,
        },
      },
    };
    const parsedNumbers = parseAdvisorIntent(invalidNumbers, vocabulary);
    expect(parsedNumbers.filterPatch.set?.minChapters).toBeUndefined();
    expect(parsedNumbers.filterPatch.set?.maxChapters).toBeUndefined();

    // Unknown genre/tag goes into unresolved list
    const unknownCriteria = {
      action: 'search',
      filterPatch: {
        set: {
          genres: ['fantasy', 'unknown-genre-xyz'],
        },
      },
      unresolved: ['non-existent-criteria'],
    };
    const parsedUnknown = parseAdvisorIntent(unknownCriteria, vocabulary);
    expect(parsedUnknown.filterPatch.set?.genres).toEqual(['fantasy']);
    expect(parsedUnknown.unresolved).toContain('unknown-genre-xyz');
    expect(parsedUnknown.unresolved).toContain('non-existent-criteria');

    // Invalid action falls back safely to 'search' or 'clarify'
    const badAction = { action: 'hacked_action' };
    expect(() => parseAdvisorIntent(badAction, vocabulary)).not.toThrow();
    expect(parseAdvisorIntent(badAction, vocabulary).action).toBe('search');
  });

  test('applyFilterPatch preserves previous filters when narrowing down and clears when requested', () => {
    const initialFilters: AdvisorFilters = {
      genres: ['fantasy'],
      tags: [419],
      excludedGenres: [],
      excludedTags: [],
      keywords: [],
      unresolved: [],
    };

    // User asks "chỉ completed" -> adds status='completed', keeps fantasy & tags
    const patchCompleted = {
      set: { status: 'completed' },
      keepExisting: true,
    };
    const updated = applyFilterPatch(initialFilters, patchCompleted);
    expect(updated.genres).toEqual(['fantasy']);
    expect(updated.tags).toEqual([419]);
    expect(updated.status).toBe('completed');

    // User asks to remove status filter
    const patchRemove = {
      remove: ['status' as keyof AdvisorFilters],
      keepExisting: true,
    };
    const cleared = applyFilterPatch(updated, patchRemove);
    expect(cleared.genres).toEqual(['fantasy']);
    expect(cleared.status).toBeUndefined();
  });

  test('createAdvisorDecoder handles split UTF-8/JSON chunks, newlines, duplicate keys, 5-card limit and HTML sanitization', () => {
    const catalog = normalizeAdvisorCatalog(realSnapshot);
    const candidateSub = catalog.slice(0, 10);
    const records: AdvisorRecord[] = [];

    const decoder = createAdvisorDecoder(candidateSub, (record) => {
      records.push(record);
    }, 'vi');

    // Chunk 1: message split across two deltas
    decoder.push('{"type":"message","text":"Chào bạn, ');
    expect(records.length).toBe(0); // incomplete line
    decoder.push('đây là một số truyện phù hợp:\\n- Hay lắm"}\n');
    expect(records.length).toBe(1);
    expect(records[0].type).toBe('message');
    if (records[0].type === 'message') {
      expect(records[0].text).toBe('Chào bạn, đây là một số truyện phù hợp:\n- Hay lắm');
    }

    // Recommendation with verified evidence
    const validBook = candidateSub[0];
    const recLine = JSON.stringify({
      type: 'recommendation',
      bookKey: validBook.key,
      evidence: validBook.genres.length > 0 ? [{ field: 'genres', value: validBook.genres[0].slug }] : [],
    }) + '\n';
    decoder.push(recLine);
    expect(records.length).toBe(2);
    expect(records[1].type).toBe('recommendation');

    // Duplicate key should be silently discarded
    decoder.push(recLine);
    expect(records.length).toBe(2);

    // Book key not in candidates should be discarded
    decoder.push(JSON.stringify({
      type: 'recommendation',
      bookKey: 'novel:fake-non-candidate-book',
      evidence: [],
    }) + '\n');
    expect(records.length).toBe(2);

    // HTML sanitization in message text
    decoder.push('{"type":"message","text":"<script>alert(1)</script><a href=\\"javascript:void(0)\\">click</a>Plain text"}\n');
    expect(records.length).toBe(3);
    if (records[2].type === 'message') {
      expect(records[2].text).not.toContain('<script>');
      expect(records[2].text).not.toContain('javascript:');
      expect(records[2].text).toContain('Plain text');
    }

    // Push 5 more recommendations (exceeding the 5-card limit)
    for (let i = 1; i <= 6; i++) {
      if (candidateSub[i]) {
        decoder.push(JSON.stringify({
          type: 'recommendation',
          bookKey: candidateSub[i].key,
          evidence: [],
        }) + '\n');
      }
    }
    const totalRecs = records.filter((r) => r.type === 'recommendation');
    expect(totalRecs.length).toBeLessThanOrEqual(5);

    // Malformed JSON should not throw
    expect(() => decoder.push('{ invalid json line }\n')).not.toThrow();
  });

  test('buildAdvisorContext enforces 2,000 char input, 12 messages limit and 24,000 char candidate budget', () => {
    const catalog = normalizeAdvisorCatalog(realSnapshot);
    const candidates = catalog.slice(0, 30);

    // Excessive whitespace trimmed, input > 2000 rejected or flagged
    const longInput = 'a'.repeat(2500);
    const contextResult = buildAdvisorContext({
      input: longInput,
      history: Array.from({ length: 20 }, (_, i) => ({
        role: i % 2 === 0 ? ('user' as const) : ('assistant' as const),
        content: `Message ${i}`,
      })),
      candidates,
      filters: { genres: ['fantasy'], tags: [], excludedGenres: [], excludedTags: [], keywords: [], unresolved: [] },
    });

    // History capped at 12 recent messages
    expect(contextResult.history.length).toBeLessThanOrEqual(12);

    // Input sanitized/capped
    expect(contextResult.input.length).toBeLessThanOrEqual(2000);

    // Metadata candidates prompt string <= 24,000 characters
    expect(contextResult.candidatesPrompt.length).toBeLessThanOrEqual(24000);

    // Delimited protection against prompt injection
    expect(contextResult.candidatesPrompt).toContain('<candidate_novels>');
    expect(contextResult.candidatesPrompt).toContain('</candidate_novels>');
  });
});
