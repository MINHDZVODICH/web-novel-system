# Prisma Schema, Seeds & Migrations

PostgreSQL 17 database schema, additive SQL migrations, baseline staging DDL, and deterministic seed helpers for NovelVerse (`@prisma/client` + `@prisma/adapter-pg`).

## Contents

| Entry | Purpose |
| --- | --- |
| `schema.prisma` | Canonical Prisma schema defining all application models (`User`, `PasswordCredential`, `RefreshFamily`, `RefreshToken`, `CredentialOperation`, `AuthorAccess`, `AuthorRestriction`, `PolicyDocument`, `PolicyRevision`, `AuthorAcceptance`, `AuditLog`, `MediaAsset`, `MediaReference`, `MediaReceipt`, `JobLease`, `Work`, `Taxonomy`, `WorkTaxonomy`, `CreateReceipt`, `MediaDiscardedVersion`, `Chapter`, `ChapterRevision`, `ChapterPageSlot`, `ChapterTitleClaim`, `ChapterCommandReceipt`, `ChapterMediaPolicy`, `ChapterMediaPolicyCurrent`, `ChapterImport`, `ChapterSchedule`, `ChapterAssetReference`, `ImportAssetReference`, `StatusWarningPreference`, `WorkDeletionReceipt`, `WorkCommandTombstone`, `RetiredMedia`, `WorkObjectCleanupJob`, `UserWorkState`, `PublicWorkMetrics`, `ReaderGuest`, `ReadingTicket`, `ReadingEvent`, `ReadingReceipt`, `ReadingRateBucket`, `ReadingDistinctChapter`, `ReadingActorHold`, `ReadingProgress`, `ReadingHistory`, `HistoryReceipt`, `ActorDailyAchievement`, `PublicWorkViewMinuteBucket`, `PublicWorkViewDailyBucket`, `RankingMetricCoverage`, `RankingSnapshot`, `RankingSnapshotRow`, `RankingSnapshotRateBucket`, `ReadingList`, `ReadingListItem`, `SavedList`, `Post`, `PostVote`, `SavedPost`, `ContentReport`, `FeedbackReview`, `Notification`, `ContactMessage`, `PasswordResetToken`, `OutboxEvent`, `UserSettings`, `UserFollow`, `UserBlock`, `Author`, `WorkAuthor`). |
| [`migrations/`](./migrations/README.md) | 30 ordered, additive SQL migrations managed with `prisma migrate deploy` and [`scripts/migrate.ts`](../scripts/migrate.ts). |
| `seed.ts` | Seeds taxonomies from [`content/taxonomies.json`](../content/taxonomies.json) and, unless `--taxonomy-only` is passed, upserts approved `author-terms` v1 from `content/author-terms.json`. |
| `seed-taxonomies.ts` | Exports `seedTaxonomies(db)` to deterministically generate UUIDv5-style IDs and upsert genre, tag, and warning rows. |
| `seed-public-policies.ts` | Exports `seedPublicPolicies(db, content)` to atomically initialize `rules` and `privacy` policy documents and revision `1` under a `policies:seed-public` advisory lock without overwriting existing policies. |
| `import-baseline.sql` | Standalone DDL (`CREATE TABLE IF NOT EXISTS`) for the pre-migration `import_sources` and `catalog_works` staging tables used by [`scripts/import.ts`](../scripts/import.ts). |

## Common Commands

- `npm run db:generate`: Generate the Prisma client.
- `npm run db:migrate`: Apply pending migrations safely via [`scripts/migrate.ts`](../scripts/migrate.ts).
- `npm run db:seed:taxonomy`: Seed taxonomies only (`tsx prisma/seed.ts --taxonomy-only`).
- `npm run db:seed`: Seed taxonomies plus approved `author-terms` (`tsx prisma/seed.ts`).
- `npm run db:seed:policies`: Initialize `rules` and `privacy` policies via [`scripts/seed-public-policies.ts`](../scripts/seed-public-policies.ts).
