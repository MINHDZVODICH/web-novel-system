import type { AdvisorNovel, AdvisorFilters } from './story-advisor-catalog';

export type AdvisorVocabulary = {
  genres: { slug: string; name: string }[];
  tags: { id: number; name: string }[];
  authors: string[];
  statuses: string[];
};

export type AdvisorIntentAction = 'search' | 'similar' | 'about' | 'clarify';

export type AdvisorFilterPatch = {
  set?: Partial<AdvisorFilters>;
  remove?: (keyof AdvisorFilters)[];
  keepExisting?: boolean;
};

export type AdvisorIntent = {
  scope?: 'new' | 'refine' | 'clarify';
  action: AdvisorIntentAction;
  language: string;
  referenceKey?: string;
  filterPatch: AdvisorFilterPatch;
  unresolved: string[];
  clarificationQuestion?: string;
};

export type AdvisorEvidence = {
  field: 'genres' | 'tags' | 'status' | 'chapter' | 'author';
  value: string | number;
};

export type AdvisorRecord =
  | { type: 'message'; text: string }
  | { type: 'recommendation'; bookKey: string; novel: AdvisorNovel; reasons: string[] }
  | { type: 'followup'; text: string };

/**
 * Sanitizes model text to avoid HTML/script/malicious links.
 */
export function sanitizeAdvisorText(rawText: string): string {
  if (!rawText || typeof rawText !== 'string') return '';
  return rawText
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/javascript:[^\s"'>]+/gi, '')
    .trim();
}

/**
 * Validates and parses intent JSON from LLM or raw input with runtime guards.
 */
export function parseAdvisorIntent(raw: unknown, vocabulary: AdvisorVocabulary): AdvisorIntent {
  const unresolved: string[] = [];

  if (!raw || typeof raw !== 'object') {
    return {
      action: 'search',
      language: 'en',
      filterPatch: { keepExisting: true },
      unresolved: [],
    };
  }

  const obj = raw as Record<string, unknown>;

  // Action
  const validActions: AdvisorIntentAction[] = ['search', 'similar', 'about', 'clarify'];
  const action: AdvisorIntentAction =
    typeof obj.action === 'string' && validActions.includes(obj.action as AdvisorIntentAction)
      ? (obj.action as AdvisorIntentAction)
      : 'search';

  // Language (default 'en' or detected)
  const language = typeof obj.language === 'string' && /^[a-z]{2,5}$/i.test(obj.language.trim())
    ? obj.language.trim().toLowerCase()
    : 'en';

  // Reference key (for similar/about)
  const referenceKey = typeof obj.referenceKey === 'string' && obj.referenceKey.trim()
    ? obj.referenceKey.trim()
    : undefined;

  // Existing unresolved
  if (Array.isArray(obj.unresolved)) {
    for (const u of obj.unresolved) {
      if (typeof u === 'string' && u.trim()) unresolved.push(u.trim());
    }
  }

  // Filter patch
  const patchRaw = obj.filterPatch && typeof obj.filterPatch === 'object' ? (obj.filterPatch as Record<string, unknown>) : {};
  const filterPatch: AdvisorFilterPatch = {
    keepExisting: patchRaw.keepExisting !== false,
  };

  if (Array.isArray(patchRaw.remove)) {
    filterPatch.remove = patchRaw.remove.filter((r): r is keyof AdvisorFilters => typeof r === 'string');
  }

  if (patchRaw.set && typeof patchRaw.set === 'object') {
    const setRaw = patchRaw.set as Record<string, unknown>;
    const setPatch: Partial<AdvisorFilters> = {};

    // Genres
    if (Array.isArray(setRaw.genres)) {
      const validGenreSlugs: string[] = [];
      const vocabGenreSlugs = new Map(vocabulary.genres.map((g) => [g.slug.toLowerCase(), g.slug]));
      const vocabGenreNames = new Map(vocabulary.genres.map((g) => [g.name.toLowerCase(), g.slug]));

      for (const g of setRaw.genres) {
        if (typeof g !== 'string') continue;
        const normalized = g.toLowerCase().trim();
        if (vocabGenreSlugs.has(normalized)) {
          validGenreSlugs.push(vocabGenreSlugs.get(normalized)!);
        } else if (vocabGenreNames.has(normalized)) {
          validGenreSlugs.push(vocabGenreNames.get(normalized)!);
        } else {
          unresolved.push(g.trim());
        }
      }
      if (validGenreSlugs.length > 0) {
        setPatch.genres = validGenreSlugs;
      }
    }

    // Tags
    if (Array.isArray(setRaw.tags)) {
      const validTagIds: number[] = [];
      const vocabTagIds = new Set(vocabulary.tags.map((t) => t.id));
      const vocabTagNames = new Map(vocabulary.tags.map((t) => [t.name.toLowerCase(), t.id]));

      for (const t of setRaw.tags) {
        if (typeof t === 'number' && vocabTagIds.has(t)) {
          validTagIds.push(t);
        } else if (typeof t === 'string') {
          const lower = t.toLowerCase().trim();
          if (vocabTagNames.has(lower)) {
            validTagIds.push(vocabTagNames.get(lower)!);
          } else {
            unresolved.push(t.trim());
          }
        } else {
          unresolved.push(String(t));
        }
      }
      if (validTagIds.length > 0) {
        setPatch.tags = validTagIds;
      }
    }

    // Status
    if (typeof setRaw.status === 'string') {
      const normStatus = setRaw.status.toLowerCase().trim();
      const validStatuses = vocabulary.statuses.map((s) => s.toLowerCase());
      if (validStatuses.includes(normStatus) || ['completed', 'releasing', 'on_hold'].includes(normStatus)) {
        setPatch.status = normStatus;
      } else {
        unresolved.push(setRaw.status);
      }
    }

    // Author
    if (typeof setRaw.author === 'string' && setRaw.author.trim()) {
      setPatch.author = setRaw.author.trim();
    }

    // Min & Max chapters
    if (typeof setRaw.minChapters === 'number' && Number.isFinite(setRaw.minChapters) && setRaw.minChapters >= 0) {
      setPatch.minChapters = Math.floor(setRaw.minChapters);
    }
    if (typeof setRaw.maxChapters === 'number' && Number.isFinite(setRaw.maxChapters) && setRaw.maxChapters >= 0) {
      setPatch.maxChapters = Math.floor(setRaw.maxChapters);
    }

    if (setPatch.minChapters !== undefined && setPatch.maxChapters !== undefined && setPatch.minChapters > setPatch.maxChapters) {
      unresolved.push('The minimum chapter count exceeds the maximum.');
    }

    // Keywords
    if (Array.isArray(setRaw.keywords)) {
      setPatch.keywords = setRaw.keywords.filter((kw): kw is string => typeof kw === 'string' && kw.trim().length > 0);
    }

    filterPatch.set = setPatch;
  }

  const clarificationQuestion =
    typeof obj.clarificationQuestion === 'string' && obj.clarificationQuestion.trim()
      ? sanitizeAdvisorText(obj.clarificationQuestion)
      : undefined;

  return {
    scope: ['new','refine','clarify'].includes(String(obj.scope)) ? obj.scope as AdvisorIntent['scope'] : undefined,
    action,
    language,
    referenceKey,
    filterPatch,
    unresolved,
    clarificationQuestion,
  };
}

/**
 * Updates an AdvisorFilters state with an incoming filter patch.
 */
export function applyFilterPatch(existing: AdvisorFilters, patch: AdvisorFilterPatch): AdvisorFilters {
  const result: AdvisorFilters = patch.keepExisting !== false
    ? {
        genres: [...existing.genres],
        tags: [...existing.tags],
        excludedGenres: [...existing.excludedGenres],
        excludedTags: [...existing.excludedTags],
        status: existing.status,
        author: existing.author,
        maxChapters: existing.maxChapters,
        minChapters: existing.minChapters,
        keywords: [...existing.keywords],
        unresolved: [...existing.unresolved],
      }
    : {
        genres: [],
        tags: [],
        excludedGenres: [],
        excludedTags: [],
        keywords: [],
        unresolved: [],
      };

  // Removals
  if (Array.isArray(patch.remove)) {
    for (const key of patch.remove) {
      if (key === 'genres') result.genres = [];
      else if (key === 'tags') result.tags = [];
      else if (key === 'excludedGenres') result.excludedGenres = [];
      else if (key === 'excludedTags') result.excludedTags = [];
      else if (key === 'status') delete result.status;
      else if (key === 'author') delete result.author;
      else if (key === 'maxChapters') delete result.maxChapters;
      else if (key === 'minChapters') delete result.minChapters;
      else if (key === 'keywords') result.keywords = [];
      else if (key === 'unresolved') result.unresolved = [];
    }
  }

  // Set additions/updates
  if (patch.set) {
    if (patch.set.genres) {
      result.genres = Array.from(new Set([...result.genres, ...patch.set.genres]));
    }
    if (patch.set.tags) {
      result.tags = Array.from(new Set([...result.tags, ...patch.set.tags]));
    }
    if (patch.set.excludedGenres) {
      result.excludedGenres = Array.from(new Set([...result.excludedGenres, ...patch.set.excludedGenres]));
    }
    if (patch.set.excludedTags) {
      result.excludedTags = Array.from(new Set([...result.excludedTags, ...patch.set.excludedTags]));
    }
    if (patch.set.status !== undefined) {
      result.status = patch.set.status;
    }
    if (patch.set.author !== undefined) {
      result.author = patch.set.author;
    }
    if (patch.set.minChapters !== undefined) {
      result.minChapters = patch.set.minChapters;
    }
    if (patch.set.maxChapters !== undefined) {
      result.maxChapters = patch.set.maxChapters;
    }
    if (patch.set.keywords) {
      result.keywords = Array.from(new Set([...result.keywords, ...patch.set.keywords]));
    }
    if (patch.set.unresolved) {
      result.unresolved = Array.from(new Set([...result.unresolved, ...patch.set.unresolved]));
    }
  }

  return result;
}

/**
 * Creates an NDJSON stream decoder that verifies records, limits to 5 recommendation cards,
 * prevents duplicates and HTML injection, and constructs grounded reasons from validated metadata.
 */
export function createAdvisorDecoder(
  candidates: AdvisorNovel[],
  onRecord: (record: AdvisorRecord) => void,
  language: string = 'en',
  requested: Partial<AdvisorFilters> = {}
) {
  const candidateMap = new Map<string, AdvisorNovel>(candidates.map((c) => [c.key, c]));
  const emittedKeys = new Set<string>();
  let recommendationCount = 0;
  let buffer = '';

  const isVi = language.toLowerCase().startsWith('vi');

  function renderEvidenceReason(novel: AdvisorNovel, ev: AdvisorEvidence): string | null {
    if (ev.field === 'genres') {
      const match = novel.genres.find(
        (g) => g.slug.toLowerCase() === String(ev.value).toLowerCase() || g.name.toLowerCase() === String(ev.value).toLowerCase()
      );
      if (match) {
        return isVi ? `Thể loại: ${match.name}` : `Genre: ${match.name}`;
      }
    } else if (ev.field === 'tags') {
      const match = novel.tags.find(
        (t) => (typeof ev.value === 'number' ? t.id === ev.value : t.name.toLowerCase() === String(ev.value).toLowerCase())
      );
      if (match) {
        return isVi ? `Đặc điểm: ${match.name}` : `Tag: ${match.name}`;
      }
    } else if (ev.field === 'status') {
      if (novel.status.toLowerCase() === String(ev.value).toLowerCase()) {
        const statusText = novel.status === 'completed' ? (isVi ? 'Đã hoàn thành' : 'Completed') : novel.status;
        return isVi ? `Trạng thái: ${statusText}` : `Status: ${statusText}`;
      }
    } else if (ev.field === 'chapter') {
      if (novel.chapterCount !== null) {
        return isVi ? `${novel.chapterCount} chương` : `${novel.chapterCount} chapters`;
      }
    } else if (ev.field === 'author') {
      const authorMatch = novel.authors.find(
        (a) => a.name.toLowerCase() === String(ev.value).toLowerCase() || a.slug.toLowerCase() === String(ev.value).toLowerCase()
      );
      if (authorMatch) {
        return isVi ? `Tác giả: ${authorMatch.name}` : `Author: ${authorMatch.name}`;
      }
    }
    return null;
  }

  function processLine(line: string) {
    const trimmed = line.trim();
    if (!trimmed) return;

    let parsed: any;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      // Malformed JSON is safely ignored
      return;
    }

    if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') {
      return;
    }

    if (parsed.type === 'message') {
      const clean = sanitizeAdvisorText(parsed.text);
      if (clean) {
        onRecord({ type: 'message', text: clean });
      }
    } else if (parsed.type === 'followup') {
      const clean = sanitizeAdvisorText(parsed.text);
      if (clean) {
        onRecord({ type: 'followup', text: clean });
      }
    } else if (parsed.type === 'recommendation') {
      if (recommendationCount >= 5) {
        return;
      }
      const bookKey = typeof parsed.bookKey === 'string' ? parsed.bookKey.trim() : '';
      if (!bookKey || emittedKeys.has(bookKey)) {
        return;
      }

      const novel = candidateMap.get(bookKey);
      if (!novel) {
        // Discard ungrounded book keys
        return;
      }

      // Ground evidence against actual novel metadata
      const reasons: string[] = novel.genres
        .filter(g=>requested.genres?.includes(g.slug))
        .map(g=>`Genre: ${g.name}`).slice(0,2);
      for(const tag of novel.tags)if(requested.tags?.includes(tag.id)&&reasons.length<2)reasons.push(`Tag: ${tag.name}`);
      if (Array.isArray(parsed.evidence)) {
        for (const ev of parsed.evidence) {
          if (ev && typeof ev === 'object' && typeof ev.field === 'string') {
            if(ev.field==='genres'&&requested.genres?.length&&!novel.genres.some(g=>requested.genres!.includes(g.slug)&&(g.slug.toLowerCase()===String(ev.value).toLowerCase()||g.name.toLowerCase()===String(ev.value).toLowerCase())))continue;
            const reason = renderEvidenceReason(novel, ev as AdvisorEvidence);
            if (reason && !reasons.includes(reason) && reasons.length < 2) {
              reasons.push(reason);
            }
          }
        }
      }

      // If no valid evidence was provided by model, default to actual genres
      if (reasons.length === 0 && novel.genres.length > 0) {
        reasons.push(isVi ? `Thể loại: ${novel.genres[0].name}` : `Genre: ${novel.genres[0].name}`);
      }

      emittedKeys.add(bookKey);
      recommendationCount++;

      onRecord({
        type: 'recommendation',
        bookKey,
        novel,
        reasons,
      });
    }
  }

  return {
    push(chunk: string) {
      buffer += chunk;
      let newlineIdx: number;
      while ((newlineIdx = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newlineIdx);
        buffer = buffer.slice(newlineIdx + 1);
        processLine(line);
      }
    },
    flush() {
      if (buffer.trim()) {
        processLine(buffer);
        buffer = '';
      }
    },
  };
}

/**
 * Builds compact prompt context within strict character budgets.
 * - Input limited to maxInputChars (default 2,000)
 * - Candidate metadata limited to maxCandidatesChars (default 24,000)
 * - History capped at maxHistory (default 12)
 * Delimited tags protect against prompt injection in novel descriptions.
 */
export function buildAdvisorContext(params: {
  input: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  candidates: AdvisorNovel[];
  filters: AdvisorFilters;
  maxInputChars?: number;
  maxCandidatesChars?: number;
  maxHistory?: number;
}): {
  input: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  candidatesPrompt: string;
  remainingCandidates: AdvisorNovel[];
} {
  const maxInputChars = params.maxInputChars ?? 2000;
  const maxCandidatesChars = params.maxCandidatesChars ?? 24000;
  const maxHistory = params.maxHistory ?? 12;

  // Sanitize & limit user input
  const trimmedInput = sanitizeAdvisorText(params.input).slice(0, maxInputChars);

  // Limit conversation history to latest 12 messages
  const history = params.history.slice(-maxHistory).map((msg) => ({
    role: msg.role,
    content: sanitizeAdvisorText(msg.content),
  }));

  // Build candidate representation with budget constraints
  let currentCandidates = [...params.candidates];

  function serialize(items: AdvisorNovel[]): string {
    const lines = items.map((novel) => {
      const safeDesc = novel.description.replace(/\n+/g, ' ').slice(0, 360);
      const genreNames = novel.genres.map((g) => g.name).join(', ');
      const tagNames = novel.tags.slice(0, 6).map((t) => t.name).join(', ');
      const chapterStr = novel.chapterCount !== null ? `${novel.chapterCount}` : 'unknown';
      return `- key: "${novel.key}" | title: "${novel.title}" | status: ${novel.status} | chapters: ${chapterStr} | genres: [${genreNames}] | tags: [${tagNames}] | desc: "${safeDesc}"`;
    });
    return `<candidate_novels>\n${lines.join('\n')}\n</candidate_novels>`;
  }

  let candidatesPrompt = serialize(currentCandidates);

  // If over candidate budget, reduce candidate count progressively without dropping hard constraints
  while (candidatesPrompt.length > maxCandidatesChars && currentCandidates.length > 1) {
    currentCandidates.pop();
    candidatesPrompt = serialize(currentCandidates);
  }

  return {
    input: trimmedInput,
    history,
    candidatesPrompt,
    remainingCandidates: currentCandidates,
  };
}
