# `frontend/data/public/reference`

Captured and normalized reference snapshots backing public catalog fallbacks, reading lists, people/leaderboards, policies, and sample reader pages.

| File | Contents |
| --- | --- |
| `authors.json` | Public author credits mapped across `293` catalog titles and `513` author entries (regenerated via `node scripts/prepare-authors.mjs`) |
| `book-reference.json` | Reference detail snapshot for `shadow-slave-not-a-very-laid-back-life` (`121` chapter metadata items, `17` rewritten demo comments, `2` reviews) |
| `catalog.json` | `293` catalog items, `sorts` (7 comic sorts), `novelSorts` (`popular`), `genres` (44), `novelGenres` (30), `tags` (300), `novelHome` (5 shelves), and a sample `author` entry |
| `details.json` | Detailed title records keyed as `comic:the-boxer` and `novel:lord-of-the-mysteries` |
| `info-pages.json` | Structured `PolicyBlock[]` content for `rules` (43 blocks) and `privacy` (33 blocks) |
| `joyboy-profile.json` | Extended public profile snapshot for `Joyboy00766` |
| `lists.json` | `62` reading lists (`items`), `popular`/`latest` sort `orders`, `userListIds`, and `userSavedIds` |
| `people.json` | `523` public user entries, 3 `leaderboard` boards (`rep`, `followers`, `time`), sample `profile`, and `connections` (`followers`, `following`, `friends`) |
| `reader-reference.json` | `801` chapter metadata entries for `after-being-reborn-i-became-a-firefighter-again` paired with `15` original neutral sample paragraphs for reader typography testing |
| `readers.json` | Sample reader payloads for `comic:the-boxer:1`, `comic:the-boxer:2`, `novel:lord-of-the-mysteries:1`, and `novel:lord-of-the-mysteries:2` |
