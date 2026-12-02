# Public Import Sources (`storage/import/sources/public`)

Public reference JSON snapshots staged from `frontend/data/public/` by `backend/scripts/prepare-import.ts`. [`catalog.json`](catalog.json) supplies the `series` entries validated and imported by `backend/scripts/import.ts`.

## Files

| File | Contents |
| --- | --- |
| [`authors.json`](authors.json) | Author directory records and associated works metadata. |
| [`book-reference.json`](book-reference.json) | Reference capture metadata, chapter counts, and sample comments/reviews for a single work. |
| [`catalog.json`](catalog.json) | Primary catalog snapshot (`series`, `sorts`, `novelSorts`, `genres`, `novelGenres`, `tags`, `novelHome`, `author`). |
| [`community.json`](community.json) | Legacy captured community boards, feeds, posts, and chat reference records. |
| [`details.json`](details.json) | Extended work details, chapter indexes, reviews, and comments for `comic:the-boxer` and `novel:lord-of-the-mysteries`. |
| [`info-pages.json`](info-pages.json) | Static community `rules` and `privacy` policy content blocks. |
| [`joyboy-profile.json`](joyboy-profile.json) | Sample reader profile snapshot (`Joyboy00766`). |
| [`lists.json`](lists.json) | Sample reading lists, sort indexes (`orders`), and user list/saved-list IDs. |
| [`people.json`](people.json) | Reader/member directory, leaderboard snapshots, profile, and social connections. |
| [`reader-reference.json`](reader-reference.json) | Reference chapter reader payload and sample paragraph fixture. |
| [`readers.json`](readers.json) | Chapter reader preview payloads for `comic:the-boxer` and `novel:lord-of-the-mysteries` (chapters 1–2). |
| [`user-works.json`](user-works.json) | Frontend prototype ownership and saved-work mapping (`Joyboy00766`, `SEVEN`). |
