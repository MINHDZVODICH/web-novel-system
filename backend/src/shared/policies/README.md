# Shared Domain Policies (`src/shared/policies`)

Reusable SQL predicates and concurrency lock-ordering helpers enforcing consistent visibility and deadlock-free transactions across features.

## Files

| File | Key Exports | Responsibility |
| --- | --- | --- |
| `public-work.ts` | `publicEligibility(alias, mode?)` | Returns a `Prisma.Sql` predicate requiring non-deleted, unlocked, `visibility = 'public'`, `medium = 'novel'`, `status IN ('releasing','hiatus','completed')`, `published_chapter_count > 0`, at least one published `'text'` chapter revision, and `effective_content_rating = 'safe'` when `mode === 'safe'`. |
| `reader-user-locks.ts` | `lockReaderUsers(tx, ids)` | Acquires deterministic `ORDER BY id FOR KEY SHARE` row locks on `users` before subsequent work locks so FK parent checks follow the global `user -> work` lock hierarchy. |
