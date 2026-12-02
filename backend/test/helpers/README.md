# Test Helpers & Fixtures (`backend/test/helpers`)

Shared test harnesses, fake service adapters, database guards, fixture builders, and wire-test CLI utilities used across `backend/test/**`.

## Files

- `test-database.ts` — `assertTestDatabase(url)` guard enforcing a `postgres:`/`postgresql:` URL whose database name ends with `_test`.
- `http-harness.ts` — `createHttpHarness(...)` booting the real Nest app via `createApp` on an ephemeral `127.0.0.1:0` port against `TEST_DATABASE_URL`, with `request()`, `resolve()`, and Prisma `db`.
- `fake-credential-provider.ts` — In-memory `FakeCredentialProvider` implementing `CredentialProvider` with fault-injection flags (`failAfterCreate`, `failAfterPassword`, `afterAuthenticate`) and write counters.
- `fake-media-storage.ts` — In-memory `FakeMediaStorage` implementing `MediaStorage` with versioned staging/verified maps, signing/deletion fault flags, and requeue tracking.
- `fake-archive-storage.ts` — In-memory `FakeArchiveStorage` implementing `ArchiveStorage` for chunked ZIP streaming and version cleanup assertions.
- `session-fixture.ts` — `MutableClock` (`Clock` test double) and `createSessionFixture(...)` registering and logging in a fresh reader with `FakeCredentialProvider`.
- `author-fixture.ts` — `testTerms` fixture blocks and `seedTestTerms(h, version)` helper for `author-terms`.
- `media-fixture.ts` — `createMediaFixture(...)`, `coverInput`, `upload(...)`, and `readyAsset(...)` helpers attaching `FakeMediaStorage` and enabling author access.
- `catalog-fixture.ts` — `createCatalogFixture(...)` seeding a ready cover plus `fantasy`/`gore` taxonomies and exposing `create(...)` (`POST /api/v1/works`).
- `chapter-fixture.ts` — `createChapterFixture(medium, ...)` creating a novel or manga draft work and exposing `command(...)` and `createChapter(...)`.
- `work-actions-fixture.ts` — `createPublishedFixture(medium)` creating a work with one immediately published novel or comic chapter.
- `wire-auth-ui-server.ts` — `createWireAuthUiServer()` convenience wrapper pairing `createHttpHarness` with `FakeCredentialProvider` and `MutableClock`.
- `assert-wire-auth-state.ts` — CLI helper targeting port `54511` `/wire_auth_20261117_test` to inspect auth/outbox state, `--set-role`, `--bump-version`, and `--cleanup` test users.
- `assert-wire-author-state.ts` — CLI helper targeting port `54511` (`/wire_auth_20261117_test` or `/wire_author_20261117_test`) to seed author terms/covers/novels, bump work versions, inspect chapters, and `--cleanup` author fixtures.
