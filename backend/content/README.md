# Backend Content Fixtures

Static JSON seed and proposal content consumed by database seeding scripts and environment preflight checks.

## Files

| File | Purpose | Consumed By |
| --- | --- | --- |
| `taxonomies.json` | Versioned (`version: 1`) list of canonical genres, tags, and content warnings (`kind`, `slug`, `name`, `minimumContentRating`). | [`prisma/seed-taxonomies.ts`](../prisma/seed-taxonomies.ts) (`npm run db:seed:taxonomy`) |
| `public-policies.json` | Initial `rules` and `privacy` policy block documents seeded as revision `1` when missing. | [`scripts/seed-public-policies.ts`](../scripts/seed-public-policies.ts) (`npm run db:seed:policies`) |
| `author-terms.proposed.json` | Draft `author-terms` v1 proposal (`"approved": false`). Operators must review and create an approved `content/author-terms.json` (`"approved": true`) before seeding author terms. | [`prisma/seed.ts`](../prisma/seed.ts) (`npm run db:seed`), [`scripts/check-uc31-environment.ts`](../scripts/check-uc31-environment.ts) |

## Author Terms Approval Workflow

Author registration (`POST /api/v1/me/author-access`) stays disabled until an approved `author-terms` v1 document exists in the database:

1. Review `author-terms.proposed.json`.
2. Create `content/author-terms.json` with `"approved": true`, `"version": 1`, and valid `blocks` starting with an `h1` element.
3. Run `npm run db:seed` (or `npm run db:seed:taxonomy` to load only taxonomies without enabling author terms).
