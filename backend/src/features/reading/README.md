# Reading Activity, History & Retention (`src/features/reading`)

Anti-abuse reading tickets and view/completion events (UC6.2), member reading progress/history, admin quarantined-event review, ranking statistics aggregation, and retention cleanup (`npm run reading:maintenance`).

## Controllers & Routes

| File | Controller & Prefix | Endpoints |
| --- | --- | --- |
| `reading.controller.ts` | `ReadingController` (`reading`) | `POST /reading/works/:workId/chapters/:chapterId/tickets`, `POST /reading/events` (IP-gated, supports authenticated members and signed guest cookies) |
| `history.controller.ts` | `HistoryController` (`me/history`, `SessionGuard`) | `GET /me/history`, `GET /me/history/:id`, `PUT /me/history/:id` |
| `reading-review.controller.ts` | `ReadingReviewController` (`admin/reading-events`, `SessionGuard`) | `GET /admin/reading-events`, `POST /admin/reading-events/:id/decision` |

## Services, Policies & Worker

- **Module:** `reading.module.ts` (`ReadingModule`, `@Global()`, exports `READING_RANKING_STATISTICS`).
- **Activity & rate policy:** `reading-ticket.service.ts` (`ReadingTicketService`), `reading-event.service.ts` (`ReadingEventService`), `reading-event.repository.ts` (`ReadingEventRepository`, `dayKey`), `reading-identity.service.ts` (`ReadingIdentityService`, `tokenHash`), `reading-rate-policy.ts` (`ReadingRatePolicy`, `minute` — enforces `READING_TRUSTED_PROXIES` IP extraction, actor/IP per-minute quotas, and distinct-chapter quarantine holds), `reading.dto.ts`.
- **History & admin review:** `history.service.ts` (`HistoryService`), `history.repository.ts` (`HistoryRepository`), `reading-review.service.ts` (`ReadingReviewService`), `ranking-statistics.ts` (`ReadingRankingStatisticsReader` implementing `READING_RANKING_STATISTICS`).
- **Retention worker:** `reading-retention.worker.ts` (`ReadingRetentionWorker` — expires quarantined events and prunes tickets > 24h, rate/distinct buckets > 48h, minute buckets > 8d, receipts/events > 35d while preserving view events referenced by completions, and daily buckets > 100d under user→work lock order) and `reading-maintenance-cli.ts` (`npm run reading:maintenance`, `--once` or hourly).
