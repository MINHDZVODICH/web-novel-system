# Rankings & Leaderboards (`src/features/rankings`)

Authenticated reader, author, and work leaderboards across `day`, `week`, and `last_month` windows using point-in-time PostgreSQL snapshots and HMAC-signed pagination cursors (UC6.7).

## Files & CLI

| File | Key Exports & Routes | Responsibility |
| --- | --- | --- |
| `rankings.module.ts` | `RankingsModule` | Registers `RankingsController` and ranking services/worker. |
| `rankings.controller.ts` | `RankingsController` (`rankings`, `SessionGuard`): `GET /rankings/readers`, `GET /rankings/authors`, `GET /rankings/works` | Validates board queries (`period`, optional `mode`, `q`, `limit`, `snapshot`, `cursor`) and returns ranked pages. |
| `rankings.service.ts` | `RankingsService` | Orchestrates snapshot creation/opening, cursor decoding, repeatable-read page selection, cover URL signing, and optional `CatalogCacheService` wrapping for initial un-cursored requests. |
| `ranking-snapshot.service.ts` | `RankingSnapshotService` | Enforces snapshot refresh rate quota, aggregates scores (`CatalogRankingAccess`, `ReadingRankingStatistics`, `RankingPeopleAccess`), checks `RankingMetricCoverage`, stores immutable snapshots (`24h` TTL), and returns `410` on expired snapshots. |
| `ranking-snapshot.repository.ts` | `RankingSnapshotRepository` | Persists `ranking_snapshots`, `ranking_snapshot_rows`, and `ranking_snapshot_rate_buckets`. |
| `ranking-page.repository.ts` | `RankingPageRepository`, `CurrentRankingRow`, `RankingPageSelection`, `personName` | Reads filtered/cursor-paginated snapshot slices joined with current user/work state. |
| `ranking-cursor.ts` | `RankingCursorCodec` | Encodes/verifies HMAC-SHA256 cursors using server-only `RANKINGS_CURSOR_SECRET` (>= 32 bytes, distinct from `JWT_SIGNING_KEY`; throws `503 RANKING_503` when misconfigured). |
| `ranking-order.ts` | `rankCandidates` | Deterministically ranks candidates by score and `tieName`. |
| `ranking-period.ts` | `rankingWindow` | Computes UTC boundaries for `day`, `week`, and `last_month` ranking periods. |
| `rankings.dto.ts` | `RankingQuery`, `parseRankingQuery` | Zod query schema and validation. |
| `ranking-cleanup.worker.ts` | `RankingCleanupWorker` | Acquires `rankings:cleanup` PostgreSQL advisory lock and deletes snapshots expired > 24h (`limit` up to 500) plus rate buckets older than 2 UTC days. |
| `ranking-cleanup-cli.ts` | Worker CLI entrypoint | Runs `RankingCleanupWorker.runOnce()` once (`--once`) or hourly (`npm run rankings:maintenance`). |

## Placeholder Subdirectories

Empty `.gitkeep`-only directories reserved for future layering: `controllers/`, `dto/`, `mappers/`, `ports/`, `repositories/`, `services/`.
