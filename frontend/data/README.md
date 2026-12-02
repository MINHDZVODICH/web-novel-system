# `frontend/data`

Static JSON snapshots and small typed constants consumed by the frontend and preparation scripts.

## Top-Level Files

| File | Contents |
| --- | --- |
| `admin-users.ts` | Display labels and TypeScript types for admin user roles (`member`, `admin`) and statuses (`active`, `locked`) |
| `contact-messages.ts` | `sampleContacts` fixture array (5 sample inbox messages) typed with `ContactMessage` from `@/lib/contact` |
| `catalog.json` | Home shelf snapshot (`sections` — 7 shelves × 12 items, `lists` — 2 list shelves × 12 items, `chat` — 4 sample entries) |
| `periods.json` | Period ranking snapshots (`Trending` and `Most Bookmarked` across `day`, `week`, `month`) |
| `the-boxer.json` | Detailed metadata snapshot for `the-boxer` (id `278`, 52 tags, 5 genres, `chapters_head`/`chapters_tail`) |
| `the-boxer-chapters.json` | Chapter listing snapshot for `the-boxer` (`128` chapter metadata items) |

## Subdirectories

See [`data/public/README.md`](./public/README.md) for an overview of `data/public/`, and individual subdirectory docs:

- [`public/chikari/`](./public/chikari/README.md) — Captured real Chikari novel and user snapshots
- [`public/demo/`](./public/demo/README.md) — Fixed demo credentials and demo work ownership fixtures
- [`public/reference/`](./public/reference/README.md) — Captured reference catalog, details, lists, people, policies, and sample reader data
