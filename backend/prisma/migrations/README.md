# Prisma Migrations

Ordered PostgreSQL 17 SQL migrations for NovelVerse (`provider = "postgresql"` in `migration_lock.toml`). Also includes `.gitkeep`.

## Additive Migration Convention

All migrations are **strictly additive** so live and pre-seeded data are preserved across upgrades:

- Never run destructive resets (`prisma migrate reset`, `prisma db push --force-reset`) on development or production databases.
- Apply migrations using `npm run db:migrate` (`tsx scripts/migrate.ts`), which executes `prisma migrate deploy`.
- If a database already contains the `import_sources` and `catalog_works` staging tables without `_prisma_migrations`, run `tsx scripts/migrate.ts --adopt-staging` to verify column shape, mark `202611110000_import_staging` as applied, and deploy all subsequent migrations.

## Migration Inventory (30 Migrations)

### Baseline, Identity, Media & Catalog (UC3.1–UC3.5)
- `202611110000_import_staging` — Staging tables (`import_sources`, `catalog_works`) baseline
- `202611110001_uc31_identity` — Core users, sessions, refresh token families, author access/restrictions, policy documents, and audit logs
- `202611110002_uc31_media` — Media assets, references, verification receipts, and job leases
- `202611110003_uc31_catalog` — Works, taxonomies, work-taxonomy joins, and create idempotency receipts
- `202611110004_uc31_constraints` — UC3.1 relational/domain constraints
- `202611110005_media_discarded_versions` — `media_discarded_versions` table for deferred versioned S3 cleanup
- `202611110006_story_format` — Story `medium` / `type` format constraints and immutability checks
- `202611110007_uc34_chapters` — Chapters, immutable revisions, schedules, and command receipts
- `202611110008_uc34_media_binding` — Chapter/import asset references and chapter media policies
- `202611110009_uc34_page_verification` — Chapter page slot tracking
- `202611110010_uc34_import_jobs` — `chapter_imports` ZIP import job queue
- `202611110011_uc34_title_keys` — `chapter_title_claims` normalized title uniqueness claims
- `202611120012_status_warning_preferences` — `status_warning_preferences` per-user modal dismissal state
- `202611120013_work_deletion` — Deletion receipts, command tombstones, `retired_media`, and `work_object_cleanup_jobs`

### Reader Library, Activity, Discovery & Rankings (UC6.1–UC6.7)
- `202611120014_reader_library` — `user_work_states` and `public_work_metrics`
- `202611120015_reader_activity` — Reading guests, tickets, events, receipts, rate buckets, progress, and history
- `202611120016_discovery_indexes` — Public catalog discovery and search indexes
- `202611130017_reader_retirement_integrity` — Atomic FK cascade integrity for retired readers
- `202611130018_reading_retention_dependency` — Retention dependency tracking between completion and view events
- `202611130019_leaderboard_daily_views` — `public_work_view_daily_buckets` and `ranking_metric_coverage`
- `202611130020_leaderboard_snapshots` — `ranking_snapshots`, `ranking_snapshot_rows`, and `ranking_snapshot_rate_buckets`
- `202611130021_leaderboard_mode_integrity` — Content-mode integrity constraints for leaderboard snapshots

### Community, Social, Auth & Profile Extensions
- `202611160001_community_lists_notifications_support` — Lists, saved lists, posts, votes, saved posts, content reports, feedback reviews, notifications, and contact messages
- `202611160002_auth_social_authors` — Password reset tokens, outbox events, user settings, follows, blocks, authors, and `work_authors`
- `202611170102_profile_media_pipeline` — Avatar/banner profile media pipeline support
- `202611180001_password_credentials` — `password_credentials` scrypt password hash table
- `202611180002_profile_sample_statistics` — `generate_profile_sample_statistics()` default and `profile_sample_statistics` JSON column
- `202611180003_member_admin_roles` — `role` column on `users` (`member` / `admin`)
- `202611190001_cover_byte_limit` — Updated cover byte limit constraint
- `202611190002_work_language` — `language` column and index on `works`
