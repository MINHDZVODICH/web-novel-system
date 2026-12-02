# `frontend/features/reading`

Public chapter content fetching for the novel reader.

| File | Key Exports |
| --- | --- |
| `public-reading-adapter.ts` | `fetchReadingChapterByNumber(workId, chapterNumber, contentMode)` — fetches `GET /reading/works/:workId/chapters/:chapterNumber` via `universalFetcher` and returns `PublicChapterRead` |
