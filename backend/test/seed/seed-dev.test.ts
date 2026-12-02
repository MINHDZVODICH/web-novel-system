import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";
import sharp from "sharp";
import { assertTestDatabase } from "../helpers/test-database";
import { createHttpHarness } from "../helpers/http-harness";
import { LocalAssetBridgeMediaStorage } from "../../src/core/storage/local-asset-bridge-storage";
import {
  assertSafeDatabaseUrl,
  redactUrl,
  deterministicId,
  sanitizeUsername,
  slugifyTag,
  extractRealAssetMetadata,
  prepareDevCompliantCover,
  buildNovelInventory,
  runDryRun,
  runDevSeed,
  resolveOrCreateWork,
  resolveOrCreateAuthor,
  resolveOrCreateUser,
  resolveOrCreateTaxonomy,
  resolveOrCreateMediaAsset,
} from "../../scripts/seed-dev";

test("assertSafeDatabaseUrl requires explicit DATABASE_URL and rejects fallbacks", () => {
  assert.throws(
    () => assertSafeDatabaseUrl(undefined),
    /DATABASE_URL environment variable is required/,
  );
  assert.throws(
    () => assertSafeDatabaseUrl(""),
    /DATABASE_URL environment variable is required/,
  );
  assert.throws(
    () => assertSafeDatabaseUrl("   "),
    /DATABASE_URL environment variable is required/,
  );
});

test("redactUrl and assertSafeDatabaseUrl strictly redact credentials without echoing passwords", () => {
  const rawWithCreds =
    "postgresql://secret_user:super_secret_password@localhost:54511/wire_public_20261117";
  const redacted = redactUrl(rawWithCreds);
  assert.ok(!redacted.includes("super_secret_password"), "Password must be redacted");
  assert.ok(redacted.includes("***"), "Password must be replaced with ***");

  const malformedWithCreds =
    "postgresql://secret_user:super_secret_password@invalid-port:abc";
  const malformedRedacted = redactUrl(malformedWithCreds);
  assert.ok(
    !malformedRedacted.includes("super_secret_password"),
    "Malformed URL must not leak password",
  );

  assert.throws(
    () => assertSafeDatabaseUrl("invalid:url:without:slash"),
    (err: any) => {
      assert.ok(!err.message.includes("super_secret_password"));
      return true;
    },
  );
});

test("assertSafeDatabaseUrl strictly rejects non-localhost hosts", () => {
  assert.throws(
    () =>
      assertSafeDatabaseUrl(
        "postgresql://novelverse:secret@db.production.internal:54511/wire_public_20261117",
      ),
    /Invalid DATABASE_URL host/,
  );
  assert.throws(
    () =>
      assertSafeDatabaseUrl(
        "postgresql://novelverse:secret@192.168.1.100:54511/wire_public_20261117",
      ),
    /Invalid DATABASE_URL host/,
  );
});

test("assertSafeDatabaseUrl strictly rejects non-54511 ports", () => {
  assert.throws(
    () =>
      assertSafeDatabaseUrl(
        "postgresql://novelverse:secret@127.0.0.1:5432/wire_public_20261117",
      ),
    /Invalid DATABASE_URL port: '5432'. Must be strictly '54511'/,
  );
  assert.throws(
    () =>
      assertSafeDatabaseUrl(
        "postgresql://novelverse:secret@localhost:5433/wire_public_20261117",
      ),
    /Invalid DATABASE_URL port: '5433'. Must be strictly '54511'/,
  );
});

test("assertSafeDatabaseUrl strictly rejects non-whitelisted databases", () => {
  assert.throws(
    () =>
      assertSafeDatabaseUrl(
        "postgresql://novelverse:secret@localhost:54511/production_db",
      ),
    /Invalid DATABASE_URL database: 'production_db'/,
  );
  assert.throws(
    () =>
      assertSafeDatabaseUrl(
        "postgresql://novelverse:secret@localhost:54511/postgres",
      ),
    /Invalid DATABASE_URL database: 'postgres'/,
  );
});

test("assertSafeDatabaseUrl accepts strictly valid isolated dev/test database URLs", () => {
  const devUrl =
    "postgresql://novelverse:secret@127.0.0.1:54511/wire_public_20261117";
  const testUrl =
    "postgresql://novelverse:secret@localhost:54511/wire_public_20261117_test";

  assert.equal(assertSafeDatabaseUrl(devUrl), devUrl);
  assert.equal(assertSafeDatabaseUrl(testUrl), testUrl);
});

test("extractRealAssetMetadata extracts offline dimensions, bytes, sha256 from disk and rejects corrupt files", async () => {
  const meta = await extractRealAssetMetadata("assets/chikari-novels/860.webp");
  assert.equal(meta.exists, true);
  assert.ok(meta.resolvedDiskPath?.includes("860.webp"));
  assert.equal(meta.width, 763);
  assert.equal(meta.height, 1080);
  assert.equal(meta.mime, "image/webp");
  assert.equal(meta.sizeBytes, 67098);
  assert.equal(
    meta.checksum,
    "0e29898322b80ab7f37af2d1d0d1485e77e03a0986d3702f820a20c8d12e14ab",
  );

  const missing = await extractRealAssetMetadata("nonexistent-path.jpg");
  assert.equal(missing.exists, false);
  assert.equal(missing.sizeBytes, null);
  assert.equal(missing.checksum, null);
  assert.equal(missing.width, null);
  assert.equal(missing.height, null);
  assert.equal(missing.mime, null);
  assert.equal(missing.resolvedDiskPath, null);
});

test("runDryRun discovers actual novel catalog without fake empty chapter bodies or fake S3 ready objects", async () => {
  const report = await runDryRun();

  assert.equal(report.mode, "dry-run");
  assert.equal(report.guards.hardcodedFallbackAllowed, false);
  assert.equal(report.guards.enforcedPort, "54511");

  // Novels discovery
  assert.ok(
    report.novels.totalDiscovered >= 100,
    `Expected at least 100 novels, found ${report.novels.totalDiscovered}`,
  );
  assert.equal(report.novels.withActualChapterBodies, 2);
  assert.equal(
    report.novels.metadataOnlyWithoutBodies,
    report.novels.totalDiscovered - 2,
  );
  assert.equal(report.novels.totalRealChapters, 3);

  // LotM chapters
  const lotm = report.novels.items.find(
    (n) => n.slug === "lord-of-the-mysteries",
  );
  assert.ok(lotm, "Lord of the Mysteries must be present in novel inventory");
  assert.equal(lotm.actualBodyChaptersCount, 2);
  assert.equal(lotm.chapters[0].number, 1);
  assert.ok(lotm.chapters[0].chars > 500);
  assert.equal(lotm.chapters[1].number, 2);
  assert.ok(lotm.chapters[1].chars > 500);

  // Firefighter chapter
  const ff = report.novels.items.find(
    (n) => n.slug === "after-being-reborn-i-became-a-firefighter-again",
  );
  assert.ok(ff, "Firefighter novel must be present in novel inventory");
  assert.equal(ff.actualBodyChaptersCount, 1);
  assert.equal(ff.chapters[0].number, 801);
  assert.ok(ff.chapters[0].chars > 500);

  // Metadata-only novel must have ZERO chapters and NO invented counters
  const shadowSlave = report.novels.items.find(
    (n) => n.slug === "shadow-slave",
  );
  assert.ok(shadowSlave, "Shadow Slave must be present");
  assert.equal(
    shadowSlave.actualBodyChaptersCount,
    0,
    "Metadata-only novels must have 0 chapters, not fabricated empty bodies",
  );
  assert.deepEqual(shadowSlave.chapters, []);

  // Proven counters honesty: verify counters are derived from source or 0, not fabricated 1000/80/45
  for (const n of report.novels.items) {
    assert.ok(
      n.provenCounters.views >= 0 &&
        n.provenCounters.bookmarks >= 0 &&
        n.provenCounters.ratingsCount >= 0,
    );
  }

  // Media assets stage: all verified disk assets marked ready via local asset bridge
  assert.equal(report.mediaAssets.verifiedReadyCount, 130);
  assert.equal(report.mediaAssets.filesFoundOnDisk, 130);
  assert.equal(report.mediaAssets.missingFiles, 0);
  assert.ok(report.mediaAssets.stage.includes("local asset bridge"));
});

test("ID collision reuse helpers abort adoption on unrelated conflict and adopt on deterministic match", async () => {
  const unrelatedExistingId = "11111111-2222-3333-4444-555555555555";
  const deterministicSeedId = "aaaaaaaa-bbbb-5ccc-addd-eeeeeeeeeeee";
  const seedOwnerId = "00000000-0000-5000-a000-000000000001";

  // Mock client testing unrelated collision (existing ID !== deterministic ID)
  const unrelatedCollisionClient = {
    async query(sql: string, params: any[]) {
      if (sql.includes("SELECT id, role, status FROM users WHERE username_key")) {
        return { rows: [{ id: unrelatedExistingId, role: "member", status: "active" }] };
      }
      if (sql.includes("SELECT id, user_id FROM authors WHERE slug")) {
        return { rows: [{ id: unrelatedExistingId, user_id: "00000000-0000-0000-0000-000000000000" }] };
      }
      if (sql.includes("SELECT id, owner_id FROM works WHERE slug")) {
        return { rows: [{ id: unrelatedExistingId, owner_id: "00000000-0000-0000-0000-000000000000" }] };
      }
      if (sql.includes("INSERT INTO taxonomies")) {
        return { rows: [] };
      }
      if (sql.includes("SELECT id FROM taxonomies WHERE")) {
        return { rows: [{ id: unrelatedExistingId }] };
      }
      if (sql.includes("SELECT id, owner_id, purpose, state, checksum FROM media_assets WHERE source_key")) {
        return {
          rows: [
            {
              id: unrelatedExistingId,
              owner_id: "unrelated-owner-id",
              purpose: "cover",
              state: "ready",
              checksum: "unrelated-hash",
            },
          ],
        };
      }
      return { rows: [] };
    },
  };

  // 1. Unrelated User conflict MUST NOT BE ADOPTED
  const userConflict = await resolveOrCreateUser(unrelatedCollisionClient, {
    deterministicId: deterministicSeedId,
    username: "unrelated_user",
    email: "unrelated@local.test",
    displayName: "Unrelated User",
    role: "member",
  });
  assert.equal(userConflict.userId, null);
  assert.equal(userConflict.adopted, false);

  // 2. Unrelated Author conflict MUST NOT BE ADOPTED
  const authorConflict = await resolveOrCreateAuthor(unrelatedCollisionClient, {
    deterministicId: deterministicSeedId,
    slug: "unrelated-author",
    name: "Unrelated Author",
    userId: seedOwnerId,
  });
  assert.equal(authorConflict.authorId, null);
  assert.equal(authorConflict.adopted, false);

  // 3. Unrelated Work conflict MUST NOT BE ADOPTED
  const workConflict = await resolveOrCreateWork(unrelatedCollisionClient, {
    deterministicId: deterministicSeedId,
    slug: "unrelated-work",
    ownerId: seedOwnerId,
    coverId: "00000000-0000-0000-0000-000000000001",
    title: "Unrelated Work",
    titleKey: "unrelated work",
    synopsis: "Synopsis",
    status: "releasing",
    chapterCount: 0,
  });
  assert.equal(workConflict.workId, null);
  assert.equal(workConflict.adopted, false);

  // 4. Unrelated Media Asset conflict MUST NOT BE ADOPTED (provenance protection)
  const mediaConflict = await resolveOrCreateMediaAsset(unrelatedCollisionClient, {
    deterministicId: deterministicSeedId,
    ownerId: seedOwnerId,
    sourceKey: "local:assets/chikari-novels/860.webp",
    declaredMime: "image/webp",
    declaredSize: 67098,
    checksum: "0e29898322b80ab7f37af2d1d0d1485e77e03a0986d3702f820a20c8d12e14ab",
    width: 763,
    height: 1080,
    mime: "image/webp",
    sizeBytes: 67098,
    isReady: true,
  });
  assert.equal(mediaConflict.assetId, null);
  assert.equal(mediaConflict.adopted, false);

  // 5. Global Taxonomies are safely resolved
  const taxRes = await resolveOrCreateTaxonomy(unrelatedCollisionClient, {
    deterministicId: deterministicSeedId,
    kind: "genre",
    slug: "fantasy",
    name: "Fantasy",
  });
  assert.equal(taxRes.taxonomyId, unrelatedExistingId);
  assert.equal(taxRes.adopted, true);

  // Mock client testing matching deterministic ID (idempotent seed re-run)
  const deterministicMatchClient = {
    async query(sql: string, params: any[]) {
      if (sql.includes("SELECT id, role, status FROM users WHERE username_key")) {
        return { rows: [{ id: deterministicSeedId, role: "member", status: "active" }] };
      }
      if (sql.includes("SELECT id, user_id FROM authors WHERE slug")) {
        return { rows: [{ id: deterministicSeedId, user_id: deterministicSeedId }] };
      }
      if (sql.includes("SELECT id, owner_id FROM works WHERE slug")) {
        return { rows: [{ id: deterministicSeedId, owner_id: deterministicSeedId }] };
      }
      if (sql.includes("SELECT id, owner_id, purpose, state, checksum, source_key FROM media_assets WHERE id =")) {
        return {
          rows: [
            {
              id: deterministicSeedId,
              owner_id: seedOwnerId,
              purpose: "cover",
              state: "ready",
              checksum: "0e29898322b80ab7f37af2d1d0d1485e77e03a0986d3702f820a20c8d12e14ab",
              source_key: "local:assets/chikari-novels/860.webp",
            },
          ],
        };
      }
      if (sql.includes("SELECT id, owner_id, purpose, state, checksum FROM media_assets WHERE source_key")) {
        return {
          rows: [
            {
              id: deterministicSeedId,
              owner_id: seedOwnerId,
              purpose: "cover",
              state: "ready",
              checksum: "0e29898322b80ab7f37af2d1d0d1485e77e03a0986d3702f820a20c8d12e14ab",
            },
          ],
        };
      }
      return { rows: [] };
    },
  };

  const userMatch = await resolveOrCreateUser(deterministicMatchClient, {
    deterministicId: deterministicSeedId,
    username: "seed_author",
    email: "seed_author@author.test",
    displayName: "Seed Author",
    role: "member",
  });
  assert.equal(userMatch.userId, deterministicSeedId);
  assert.equal(userMatch.adopted, true);

  const authorMatch = await resolveOrCreateAuthor(deterministicMatchClient, {
    deterministicId: deterministicSeedId,
    slug: "seed-author",
    name: "Seed Author",
    userId: deterministicSeedId,
  });
  assert.equal(authorMatch.authorId, deterministicSeedId);
  assert.equal(authorMatch.adopted, true);

  const workMatch = await resolveOrCreateWork(deterministicMatchClient, {
    deterministicId: deterministicSeedId,
    slug: "seed-novel",
    ownerId: deterministicSeedId,
    coverId: deterministicSeedId,
    title: "Seed Novel",
    titleKey: "seed novel",
    synopsis: "Seed Synopsis",
    status: "releasing",
    chapterCount: 0,
  });
  assert.equal(workMatch.workId, deterministicSeedId);
  assert.equal(workMatch.adopted, true);

  const mediaMatch = await resolveOrCreateMediaAsset(deterministicMatchClient, {
    deterministicId: deterministicSeedId,
    ownerId: seedOwnerId,
    sourceKey: "local:assets/chikari-novels/860.webp",
    declaredMime: "image/webp",
    declaredSize: 67098,
    checksum: "0e29898322b80ab7f37af2d1d0d1485e77e03a0986d3702f820a20c8d12e14ab",
    width: 763,
    height: 1080,
    mime: "image/webp",
    sizeBytes: 67098,
    isReady: true,
  });
  assert.equal(mediaMatch.assetId, deterministicSeedId);
  assert.equal(mediaMatch.adopted, true);
});

test("Real PG preservation: unrelated existing account/work is NOT adopted or mutated", async (t) => {
  const dbUrl = process.env.TEST_DATABASE_URL;
  if (!dbUrl) {
    t.skip("TEST_DATABASE_URL not set; skipping live PG preservation test");
    return;
  }
  assertSafeDatabaseUrl(dbUrl);
  assertTestDatabase(dbUrl);

  const client = new Client({ connectionString: dbUrl });
  await client.connect();
  try {
    await client.query("BEGIN");

    // 1. Create unrelated pre-existing user (reader) with length <= 22 chars
    const unrelatedUserId = randomUUID();
    const suffix = randomBytes(4).toString("hex");
    const unrelatedUsername = `unrel_${suffix}`.slice(0, 22);
    await client.query(
      `INSERT INTO users (
         id, username, username_key, email, email_key, display_name,
         role, status, identity_state, credential_state, email_verified,
         credential_generation, version, created_at, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, 'Unrelated User', 'reader', 'active', 'ready', 'ready', true, 1, 1, NOW(), NOW())`,
      [
        unrelatedUserId,
        unrelatedUsername,
        unrelatedUsername.toLowerCase(),
        `${unrelatedUsername}@example.test`,
        `${unrelatedUsername}@example.test`.toLowerCase(),
      ],
    );

    // 2. Create unrelated pre-existing work owned by unrelated user
    const unrelatedWorkId = randomUUID();
    const unrelatedCoverId = randomUUID();
    const unrelatedWorkSlug = `unrel-nov-${suffix}`;

    // Create a valid dummy cover matching DB check constraints (width>=600, height>=800, declared_mime/mime in jpeg/png)
    await client.query(
      `INSERT INTO media_assets (
         id, owner_id, purpose, source_key, declared_mime, declared_size,
         state, source_version_id, verified_object_key, checksum, width, height, mime, size_bytes, created_at, ready_at
       )
       VALUES ($1, $2, 'cover', $3, 'image/jpeg', 10000, 'ready', 'local-dev', 'local:dummy', 'dummy-hash', 600, 800, 'image/jpeg', 10000, NOW(), NOW())`,
      [unrelatedCoverId, unrelatedUserId, `dummy-${unrelatedWorkSlug}`],
    );

    await client.query(
      `INSERT INTO works (
         id, owner_id, cover_id, slug, title, title_key, synopsis,
         medium, type, status, visibility, creation_complete, locked,
         version, chapter_count, published_chapter_count, release_year,
         declared_content_rating, effective_content_rating,
         created_at, updated_at
       )
       VALUES ($1, $2, $3, $4, 'Unrelated Title', 'unrelated title', 'Synopsis', 'novel', 'Novel', 'releasing', 'public', true, false, 1, 0, 0, 2026, 'safe', 'safe', NOW(), NOW())`,
      [unrelatedWorkId, unrelatedUserId, unrelatedCoverId, unrelatedWorkSlug],
    );

    // 3. Construct a colliding test inventory targeting the existing unrelated username and novel slug
    const collidingInventory = {
      novels: new Map([
        [
          unrelatedWorkSlug,
          {
            slug: unrelatedWorkSlug,
            title: "Colliding Novel",
            primaryAuthorSlug: unrelatedUsername,
            synopsis: "Colliding synopsis",
            status: "releasing",
            type: "Novel",
            coverPath: "assets/chikari-novels/860.webp",
            rawSource: {},
            totalSourceChapters: 1,
            chaptersWithBody: [
              {
                number: 1,
                title: "Colliding Chapter 1",
                body: "This body must NEVER be attached to unrelated pre-existing work.",
                paragraphsCount: 1,
                characterCount: 65,
              },
            ],
            genres: [],
            tags: [],
            coverMetadata: await extractRealAssetMetadata("assets/chikari-novels/860.webp"),
          },
        ],
      ]),
      taxonomies: new Map(),
      authors: new Map([
        [
          unrelatedUsername,
          {
            slug: unrelatedUsername,
            name: "Colliding Author",
          },
        ],
      ]),
    };

    // 4. Run the ACTUAL seed import logic via runDevSeed in transactional noCommit mode
    const report = await runDevSeed(dbUrl, {
      client,
      noCommit: true,
      inventory: collidingInventory as any,
    });

    // 5. Assert collision was detected and skipped at import level
    assert.equal(report.works.skippedCollisions, 1, "Colliding work must be counted in skippedCollisions");

    // 6. Verify caller SKIPPED author_access and terms for the unrelated user
    const accessRows = await client.query(
      `SELECT * FROM author_access WHERE user_id = $1`,
      [unrelatedUserId],
    );
    assert.equal(accessRows.rows.length, 0, "Unrelated user must NOT receive author_access");

    const acceptanceRows = await client.query(
      `SELECT * FROM author_acceptances WHERE user_id = $1`,
      [unrelatedUserId],
    );
    assert.equal(acceptanceRows.rows.length, 0, "Unrelated user must NOT have author_acceptances");

    const authorProfileRows = await client.query(
      `SELECT * FROM authors WHERE user_id = $1`,
      [unrelatedUserId],
    );
    assert.equal(authorProfileRows.rows.length, 0, "Unrelated user must NOT have author profile created");

    // 7. Verify caller SKIPPED work_authors and chapter attachments for the unrelated work
    const workAuthors = await client.query(
      `SELECT * FROM work_authors WHERE work_id = $1`,
      [unrelatedWorkId],
    );
    assert.equal(workAuthors.rows.length, 0, "Unrelated work must NOT have work_authors attached");

    const chapters = await client.query(
      `SELECT * FROM chapters WHERE work_id = $1`,
      [unrelatedWorkId],
    );
    assert.equal(chapters.rows.length, 0, "Unrelated work must NOT have chapters attached");

    // 8. Verify existing records remained 100% intact and unmutated
    const userRow = await client.query(
      `SELECT role, status FROM users WHERE id = $1`,
      [unrelatedUserId],
    );
    assert.equal(userRow.rows[0].role, "member", "Existing user role must not be mutated");

    const workRow = await client.query(
      `SELECT chapter_count FROM works WHERE id = $1`,
      [unrelatedWorkId],
    );
    assert.equal(workRow.rows[0].chapter_count, 0, "Existing work chapter_count must not be mutated");
  } finally {
    // 9. Roll back own fixtures cleanly
    await client.query("ROLLBACK");
    await client.end();
  }
});

test("Owner reassignment protection: resolveOrCreateWork and runDevSeed reject adoption if owner_id changed", async () => {
  const dbUrl = process.env.TEST_DATABASE_URL;
  if (!dbUrl) return;

  const client = new Client({ connectionString: dbUrl });
  await client.connect();
  try {
    await client.query("BEGIN");

    const suffix = randomBytes(4).toString("hex");
    const novelSlug = `reassigned-nov-${suffix}`;
    const authorSlug = `reassigned-auth-${suffix}`;
    const workDeterministicId = deterministicId("work", `novel:${novelSlug}`);
    const originalAuthorUserId = deterministicId("user", `author:${authorSlug}`);

    // Create user A (the seed author user)
    const userAUsername = sanitizeUsername(authorSlug);
    await client.query(
      `INSERT INTO users (
         id, username, username_key, email, email_key, display_name,
         role, status, identity_state, credential_state, email_verified,
         credential_generation, version, created_at, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, 'Original Author', 'author', 'active', 'ready', 'ready', true, 1, 1, NOW(), NOW())`,
      [
        originalAuthorUserId,
        userAUsername,
        userAUsername.toLowerCase(),
        `${userAUsername}@example.test`,
        `${userAUsername}@example.test`.toLowerCase(),
      ],
    );

    // Create user B (transferred owner)
    const transferredUserId = randomUUID();
    const userBUsername = `trans_${suffix}`.slice(0, 22);
    await client.query(
      `INSERT INTO users (
         id, username, username_key, email, email_key, display_name,
         role, status, identity_state, credential_state, email_verified,
         credential_generation, version, created_at, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, 'Transferred Owner', 'reader', 'active', 'ready', 'ready', true, 1, 1, NOW(), NOW())`,
      [
        transferredUserId,
        userBUsername,
        userBUsername.toLowerCase(),
        `${userBUsername}@example.test`,
        `${userBUsername}@example.test`.toLowerCase(),
      ],
    );

    // Create a cover owned by user B
    const coverId = randomUUID();
    await client.query(
      `INSERT INTO media_assets (
         id, owner_id, purpose, source_key, declared_mime, declared_size,
         state, source_version_id, verified_object_key, checksum, width, height, mime, size_bytes, created_at, ready_at
       )
       VALUES ($1, $2, 'cover', $3, 'image/jpeg', 10000, 'ready', 'local-dev', 'local:dummy', 'hash', 600, 800, 'image/jpeg', 10000, NOW(), NOW())`,
      [coverId, transferredUserId, `dummy-${novelSlug}`],
    );

    // Insert work with deterministic ID, but owner_id is transferredUserId!
    await client.query(
      `INSERT INTO works (
         id, owner_id, cover_id, slug, title, title_key, synopsis,
         medium, type, status, visibility, creation_complete, locked,
         version, chapter_count, published_chapter_count, release_year,
         declared_content_rating, effective_content_rating,
         created_at, updated_at
       )
       VALUES ($1, $2, $3, $4, 'Reassigned Work', 'reassigned work', 'Synopsis', 'novel', 'Novel', 'releasing', 'public', true, false, 1, 0, 0, 2026, 'safe', 'safe', NOW(), NOW())`,
      [workDeterministicId, transferredUserId, coverId, novelSlug],
    );

    // 1. Direct helper test: resolveOrCreateWork with originalAuthorUserId MUST return adopted: false
    const directRes = await resolveOrCreateWork(client, {
      deterministicId: workDeterministicId,
      slug: novelSlug,
      ownerId: originalAuthorUserId,
      coverId,
      title: "Reassigned Work",
      titleKey: "reassigned work",
      synopsis: "Synopsis",
      status: "releasing",
      chapterCount: 1,
    });
    assert.equal(directRes.adopted, false, "resolveOrCreateWork must reject adoption when owner_id differs");
    assert.equal(directRes.workId, null, "workId must be null when adoption rejected");

    // 2. Integration test via runDevSeed: must skip work and record skippedCollisions
    const testInventory = {
      novels: new Map([
        [
          novelSlug,
          {
            slug: novelSlug,
            title: "Reassigned Work",
            primaryAuthorSlug: authorSlug,
            synopsis: "Synopsis",
            status: "releasing",
            type: "Novel",
            coverPath: "assets/chikari-novels/860.webp",
            rawSource: {},
            totalSourceChapters: 1,
            chaptersWithBody: [
              {
                number: 1,
                title: "Chapter 1",
                body: "Body should never be attached",
                paragraphsCount: 1,
                characterCount: 28,
              },
            ],
            genres: [],
            tags: [],
            coverMetadata: await extractRealAssetMetadata("assets/chikari-novels/860.webp"),
          },
        ],
      ]),
      taxonomies: new Map(),
      authors: new Map([
        [
          authorSlug,
          {
            slug: authorSlug,
            name: "Original Author",
          },
        ],
      ]),
    };

    const report = await runDevSeed(dbUrl, {
      client,
      noCommit: true,
      inventory: testInventory as any,
    });

    assert.equal(report.works.skippedCollisions, 1, "Must report skipped collision for reassigned work");
    assert.equal(report.works.inserted, 0, "No works should be inserted");
    assert.equal(report.works.reused, 0, "Reassigned work must NOT be reused");

    // Verify existing work owner was NOT changed
    const checkWork = await client.query(`SELECT owner_id FROM works WHERE id = $1`, [workDeterministicId]);
    assert.equal(checkWork.rows[0].owner_id, transferredUserId, "Owner must remain transferredUserId");

    // Verify chapters were NOT attached
    const checkChapters = await client.query(`SELECT * FROM chapters WHERE work_id = $1`, [workDeterministicId]);
    assert.equal(checkChapters.rows.length, 0, "No chapters should be attached to reassigned work");
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
});

test("Author linkage protection: resolveOrCreateAuthor rejects adoption if user_id linked to different user", async () => {
  const dbUrl = process.env.TEST_DATABASE_URL;
  if (!dbUrl) return;

  const client = new Client({ connectionString: dbUrl });
  await client.connect();
  try {
    await client.query("BEGIN");

    const suffix = randomBytes(4).toString("hex");
    const authorSlug = `author-link-${suffix}`;
    const authorDeterministicId = deterministicId("author", authorSlug);

    const userAId = randomUUID();
    const userBId = randomUUID();

    // Insert user A & B
    for (const [id, name] of [[userAId, `uA_${suffix}`], [userBId, `uB_${suffix}`]] as const) {
      await client.query(
        `INSERT INTO users (
           id, username, username_key, email, email_key, display_name,
           role, status, identity_state, credential_state, email_verified,
           credential_generation, version, created_at, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, 'User', 'author', 'active', 'ready', 'ready', true, 1, 1, NOW(), NOW())`,
        [id, name, name.toLowerCase(), `${name}@example.test`, `${name}@example.test`.toLowerCase()],
      );
    }

    // Insert author row linked to user B
    await client.query(
      `INSERT INTO authors (id, slug, name, bio, user_id, created_at, updated_at)
       VALUES ($1, $2, 'Author Link', 'Bio', $3, NOW(), NOW())`,
      [authorDeterministicId, authorSlug, userBId],
    );

    // Call resolveOrCreateAuthor with user A
    const res = await resolveOrCreateAuthor(client, {
      deterministicId: authorDeterministicId,
      slug: authorSlug,
      name: "Author Link",
      userId: userAId,
    });

    assert.equal(res.adopted, false, "Must reject adoption when user_id differs");
    assert.equal(res.authorId, null, "authorId must be null when adoption rejected");
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
});

test("Mapping no-write rollback: runDevSeed with noCommit does NOT write repository mapping file", async () => {
  const dbUrl = process.env.TEST_DATABASE_URL;
  if (!dbUrl) return;

  const mappingPath = resolve(__dirname, "../../../storage/import/canonical-model-mapping.json");
  const hadFileBefore = existsSync(mappingPath);

  const client = new Client({ connectionString: dbUrl });
  await client.connect();
  try {
    await client.query("BEGIN");

    const suffix = randomBytes(4).toString("hex");
    const novelSlug = `map-test-${suffix}`;
    const authorSlug = `map-auth-${suffix}`;

    const testInventory = {
      novels: new Map([
        [
          novelSlug,
          {
            slug: novelSlug,
            title: "Mapping Test Novel",
            primaryAuthorSlug: authorSlug,
            synopsis: "Synopsis",
            status: "releasing",
            type: "Novel",
            coverPath: "assets/chikari-novels/860.webp",
            rawSource: {},
            totalSourceChapters: 0,
            chaptersWithBody: [],
            genres: [],
            tags: [],
            coverMetadata: await extractRealAssetMetadata("assets/chikari-novels/860.webp"),
          },
        ],
      ]),
      taxonomies: new Map(),
      authors: new Map([
        [
          authorSlug,
          {
            slug: authorSlug,
            name: "Mapping Author",
          },
        ],
      ]),
    };

    const report = await runDevSeed(dbUrl, {
      client,
      noCommit: true,
      inventory: testInventory as any,
    });

    // In memory mapping should be returned
    assert.ok(report.canonicalMapping, "canonicalMapping must be returned in report");
    assert.ok(report.canonicalMapping[`novel:${novelSlug}`], "novel must be present in canonicalMapping");

    // But no repository file must be created or modified on disk!
    if (!hadFileBefore) {
      assert.equal(existsSync(mappingPath), false, "canonical-model-mapping.json must NOT be written when noCommit=true");
    }
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
});

test("Fixture-based idempotency two-run on owned testDB: runDevSeed twice produces identical catalog with 0 re-inserts", async () => {
  const dbUrl = process.env.TEST_DATABASE_URL;
  if (!dbUrl) return;

  const client = new Client({ connectionString: dbUrl });
  await client.connect();
  try {
    await client.query("BEGIN");

    const suffix = randomBytes(4).toString("hex");
    const novelSlug1 = `idem-nov1-${suffix}`;
    const novelSlug2 = `idem-nov2-${suffix}`;
    const authorSlug = `idem-auth-${suffix}`;

    const testInventory = {
      novels: new Map([
        [
          novelSlug1,
          {
            slug: novelSlug1,
            title: "Idempotent Novel 1",
            primaryAuthorSlug: authorSlug,
            synopsis: "Synopsis 1",
            status: "releasing",
            type: "Novel",
            coverPath: "assets/chikari-novels/860.webp",
            rawSource: { views: 100 },
            totalSourceChapters: 1,
            chaptersWithBody: [
              {
                number: 1,
                title: "Chapter 1",
                body: "Body 1",
                paragraphsCount: 1,
                characterCount: 6,
              },
            ],
            genres: [],
            tags: [],
            coverMetadata: await extractRealAssetMetadata("assets/chikari-novels/860.webp"),
          },
        ],
        [
          novelSlug2,
          {
            slug: novelSlug2,
            title: "Idempotent Novel 2",
            primaryAuthorSlug: authorSlug,
            synopsis: "Synopsis 2",
            status: "releasing",
            type: "Novel",
            coverPath: "assets/chikari-novels/1005.webp",
            rawSource: { views: 200 },
            totalSourceChapters: 0,
            chaptersWithBody: [],
            genres: [],
            tags: [],
            coverMetadata: await extractRealAssetMetadata("assets/chikari-novels/1005.webp"),
          },
        ],
      ]),
      taxonomies: new Map(),
      authors: new Map([
        [
          authorSlug,
          {
            slug: authorSlug,
            name: "Idempotent Author",
          },
        ],
      ]),
    };

    // First run: inserts works
    const report1 = await runDevSeed(dbUrl, {
      client,
      noCommit: true,
      inventory: testInventory as any,
    });

    assert.equal(report1.works.inserted, 2, "Run 1 must insert 2 works");
    assert.equal(report1.works.reused, 0, "Run 1 must reuse 0 works");
    assert.equal(report1.works.total, 2, "Run 1 total must be 2");
    assert.equal(report1.dailyViews.totalBuckets, 0, "Must not fabricate daily views");
    assert.equal(report1.dailyAchievements.totalBuckets, 0, "Must not fabricate achievements");

    // Second run: reuses all works without duplicate insertion
    const report2 = await runDevSeed(dbUrl, {
      client,
      noCommit: true,
      inventory: testInventory as any,
    });

    assert.equal(report2.works.inserted, 0, "Run 2 must insert 0 works");
    assert.equal(report2.works.reused, 2, "Run 2 must reuse 2 works");
    assert.equal(report2.works.skipped, 0, "Run 2 must skip 0 works");
    assert.equal(report2.works.total, 2, "Run 2 total must equal Run 1 total");
    assert.equal(report2.chapters.inserted, 0, "Run 2 must insert 0 chapters");
    assert.equal(report2.chapters.reused, 1, "Run 2 must reuse 1 chapter");

    // Verify NO synthetic author_access or author_acceptances were inserted
    const userId = deterministicId("user", `author:${authorSlug}`);
    const access = await client.query(`SELECT * FROM author_access WHERE user_id = $1`, [userId]);
    assert.equal(access.rows.length, 0, "No synthetic author_access should be inserted");
    const acceptances = await client.query(`SELECT * FROM author_acceptances WHERE user_id = $1`, [userId]);
    assert.equal(acceptances.rows.length, 0, "No synthetic author_acceptances should be inserted");
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
});

test("Regression: stored media_assets metadata strictly matches actual delivered file bytes from LocalAssetBridgeMediaStorage", async () => {
  const dbUrl = process.env.TEST_DATABASE_URL;
  if (!dbUrl) return;

  const inv = await buildNovelInventory();
  const lotm = inv.novels.get("lord-of-the-mysteries");
  assert.ok(lotm, "Lord of the Mysteries must exist in inventory");
  assert.ok(lotm.coverMetadata.exists && lotm.coverMetadata.resolvedDiskPath);

  // Derive genuinely compliant cover via sharp
  const compliant = await prepareDevCompliantCover(
    lotm.slug,
    lotm.coverMetadata.resolvedDiskPath,
    lotm.coverMetadata.mime || "image/webp",
    lotm.coverMetadata.width || 450,
    lotm.coverMetadata.height || 600,
  );
  assert.ok(compliant, "Derived cover must be produced");
  assert.equal(compliant.mime, "image/jpeg");
  assert.ok(compliant.width >= 600, "Compliant width must be >= 600");
  assert.ok(compliant.height >= 800, "Compliant height must be >= 800");
  assert.ok(
    compliant.sourceKey.startsWith("local:assets/dev-covers/"),
    `sourceKey must use dev-covers prefix: ${compliant.sourceKey}`,
  );

  const client = new Client({ connectionString: dbUrl });
  await client.connect();
  try {
    await client.query("BEGIN");

    const authorUserId = deterministicId(
      "user",
      `author:${lotm.primaryAuthorSlug}`,
    );
    await resolveOrCreateUser(client, {
      deterministicId: authorUserId,
      username: sanitizeUsername(lotm.primaryAuthorSlug),
      email: `${sanitizeUsername(lotm.primaryAuthorSlug)}@author.novelverse.local`,
      displayName: "Author",
      role: "member",
    });

    const coverId = deterministicId("cover", `novel:${lotm.slug}`);
    await resolveOrCreateMediaAsset(client, {
      deterministicId: coverId,
      ownerId: authorUserId,
      sourceKey: compliant.sourceKey,
      declaredMime: compliant.mime,
      declaredSize: compliant.sizeBytes,
      checksum: compliant.checksum,
      width: compliant.width,
      height: compliant.height,
      mime: compliant.mime,
      sizeBytes: compliant.sizeBytes,
      isReady: true,
      verifiedObjectKey: compliant.sourceKey,
    });

    // Query DB row directly
    const res = await client.query(
      `SELECT * FROM media_assets WHERE id = $1`,
      [coverId],
    );
    assert.equal(res.rows.length, 1);
    const row = res.rows[0];

    // Assert stored metadata adheres to PostgreSQL constraints
    assert.equal(row.purpose, "cover");
    assert.equal(row.state, "ready");
    assert.equal(row.mime, "image/jpeg");
    assert.equal(row.declared_mime, "image/jpeg");
    assert.ok(row.width >= 600);
    assert.ok(row.height >= 800);
    assert.equal(row.source_key, compliant.sourceKey);
    assert.equal(row.verified_object_key, compliant.sourceKey);

    // Instantiate LocalAssetBridgeMediaStorage
    const bridge = new LocalAssetBridgeMediaStorage({
      databaseUrl: dbUrl,
      webOrigin: "http://127.0.0.1:3000",
      appUrl: "http://127.0.0.1:3000",
      port: 4000,
      nodeEnv: "test",
      jwtSigningKey: "01234567890123456789012345678901",
      jwtKeyId: "current",
      jwtPreviousKeys: {},
      resetTokenOutboxKey: Buffer.alloc(32),
      localAssetBridge: true,
      localAssetOrigin: "http://127.0.0.1:3000",
    } as any);

    // Read delivered bytes
    const delivered = await bridge.readVersion(row.source_key, "local-dev");
    assert.ok(delivered instanceof Uint8Array);

    // 1. Exact byte count match: delivered bytes vs stored size_bytes
    assert.equal(
      delivered.length,
      row.size_bytes,
      "Delivered bytes length must strictly equal media_assets.size_bytes",
    );

    // 2. Exact checksum match: delivered bytes SHA-256 vs stored checksum
    const deliveredHash = createHash("sha256").update(delivered).digest("hex");
    assert.equal(
      deliveredHash,
      row.checksum,
      "Delivered bytes SHA-256 must strictly equal media_assets.checksum",
    );

    // 3. Exact decoded MIME / format match: delivered file format vs stored MIME
    const deliveredMeta = await sharp(delivered).metadata();
    assert.equal(
      deliveredMeta.format,
      "jpeg",
      "Delivered image format must strictly be jpeg",
    );
    assert.equal(
      row.mime,
      "image/jpeg",
      "Stored MIME must strictly be image/jpeg",
    );

    // 4. Exact dimensions match: decoded width/height vs stored dimensions
    assert.equal(
      deliveredMeta.width,
      row.width,
      "Delivered width must strictly equal media_assets.width",
    );
    assert.equal(
      deliveredMeta.height,
      row.height,
      "Delivered height must strictly equal media_assets.height",
    );

    // 5. Signed access URL matches trusted origin
    const signedUrl = await bridge.signAccess(
      row.verified_object_key,
      new Date(),
    );
    assert.ok(
      signedUrl.startsWith("http://127.0.0.1:3000/assets/dev-covers/"),
      `Signed URL must use trusted origin: ${signedUrl}`,
    );
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
});

test("Actual inventory two-run on testDB with API reads and cover delivery: complete import is idempotent and readable via HTTP", async () => {
  const dbUrl = process.env.SEED_FULL_TEST_DATABASE_URL;
  if (!dbUrl) return;

  const inv = await buildNovelInventory();
  assert.ok(
    inv.novels.size >= 100,
    "Actual novel inventory must have >= 100 novels",
  );

  assert.equal(new URL(dbUrl).pathname, "/wire_public_seed_integration_test");
  const client = new Client({ connectionString: dbUrl });
  await client.connect();
  try {
    const result = await client.query("SELECT COUNT(*)::int AS count FROM works");
    assert.equal(result.rows[0].count, 0, "Use a fresh migrated integration database");
  } finally {
    await client.end();
  }

  // Run 1: Live import of complete actual inventory into isolated testDB
  const report1 = await runDevSeed(dbUrl, { inventory: inv });

  assert.equal(report1.works.total, 130, "Run 1 must import 130 eligible works");
  assert.equal(report1.works.skipped, 0, "0 existing works must be protected against owner mismatch collision");
  assert.equal(
    report1.works.withRealBodies,
    2,
    "Only LotM and Firefighter have real bodies in actual inventory",
  );
  assert.equal(
    report1.chapters.total,
    3,
    "Run 1 must include LotM ch1, ch2, and Firefighter ch801",
  );
  assert.equal(report1.chapters.withRealBodies, 3);
  assert.equal(
    report1.dailyViews.totalBuckets,
    0,
    "Must not fabricate daily views",
  );
  assert.equal(
    report1.dailyAchievements.totalBuckets,
    0,
    "Must not fabricate daily achievements",
  );

  // Run 2: Re-run must be 100% idempotent
  const report2 = await runDevSeed(dbUrl, { inventory: inv });

  assert.equal(report2.works.inserted, 0, "Run 2 must insert 0 works");
  assert.equal(
    report2.works.reused,
    report1.works.total,
    "Run 2 must reuse all works from Run 1",
  );
  assert.equal(report2.works.skipped, 0);
  assert.equal(report2.works.total, report1.works.total);
  assert.equal(report2.chapters.inserted, 0, "Run 2 must insert 0 chapters");
  assert.equal(
    report2.chapters.reused,
    3,
    "Run 2 must reuse all 3 chapters from Run 1",
  );

  // Boot HTTP harness on the seeded testDB with local asset bridge enabled
  process.env.LOCAL_ASSET_BRIDGE = "true";
  const h = await createHttpHarness({ databaseUrl: dbUrl });

  try {
    // 1. Lord of the Mysteries catalog read
    const lotmId = deterministicId("work", "novel:lord-of-the-mysteries");
    const lotmRes = await h.request({
      method: "GET",
      path: `/api/v1/works/${lotmId}`,
    });
    assert.equal(lotmRes.status, 200, "LotM catalog read must succeed with 200");
    const lotmData = lotmRes.body.data || lotmRes.body;
    assert.equal(lotmData.slug, "lord-of-the-mysteries");
    assert.equal(lotmData.title, "Lord of the Mysteries");
    assert.equal(lotmData.status, "completed");
    assert.ok(
      lotmData.coverUrl?.includes(
        "/assets/dev-covers/lord-of-the-mysteries.",
      ),
      `LotM coverUrl must deliver derived cover: ${lotmData.coverUrl}`,
    );

    // 2. Lord of the Mysteries chapter reads (numeric endpoint)
    const ch1Res = await h.request({
      method: "GET",
      path: `/api/v1/reading/works/${lotmId}/chapters/1`,
    });
    assert.equal(ch1Res.status, 200, "LotM Ch 1 read must succeed with 200");
    const ch1Data = ch1Res.body.data || ch1Res.body;
    assert.equal(ch1Data.number, 1);
    assert.equal(ch1Data.medium, "novel");
    assert.ok(ch1Data.title.includes("Crimson"));
    assert.ok(typeof ch1Data.body === "string" && ch1Data.body.length > 500);

    const ch2Res = await h.request({
      method: "GET",
      path: `/api/v1/reading/works/${lotmId}/chapters/2`,
    });
    assert.equal(ch2Res.status, 200, "LotM Ch 2 read must succeed with 200");
    const ch2Data = ch2Res.body.data || ch2Res.body;
    assert.equal(ch2Data.number, 2);
    assert.equal(ch2Data.medium, "novel");
    assert.ok(ch2Data.title.includes("Situation"));
    assert.ok(typeof ch2Data.body === "string" && ch2Data.body.length > 500);

    // 3. Firefighter catalog and chapter read
    const ffId = deterministicId(
      "work",
      "novel:after-being-reborn-i-became-a-firefighter-again",
    );
    const ffRes = await h.request({
      method: "GET",
      path: `/api/v1/works/${ffId}`,
    });
    assert.equal(
      ffRes.status,
      200,
      "Firefighter catalog read must succeed with 200",
    );
    const ffData = ffRes.body.data || ffRes.body;
    assert.equal(
      ffData.slug,
      "after-being-reborn-i-became-a-firefighter-again",
    );
    assert.ok(
      ffData.coverUrl?.includes(
        "/assets/dev-covers/after-being-reborn-i-became-a-firefighter-again.",
      ),
      `Firefighter coverUrl must deliver derived cover: ${ffData.coverUrl}`,
    );

    const ffChRes = await h.request({
      method: "GET",
      path: `/api/v1/reading/works/${ffId}/chapters/801`,
    });
    assert.equal(
      ffChRes.status,
      200,
      "Firefighter Ch 801 read must succeed with 200",
    );
    const ffChData = ffChRes.body.data || ffChRes.body;
    assert.equal(ffChData.number, 801);
    assert.equal(ffChData.medium, "novel");
    assert.ok(typeof ffChData.body === "string" && ffChData.body.length > 500);

    // 4. Metadata-only novel check (e.g. shadow-slave)
    // Novels without published chapters are correctly not publicly eligible per publicEligibility policy
    const ssId = deterministicId("work", "novel:shadow-slave");
    const ssRes = await h.request({
      method: "GET",
      path: `/api/v1/works/${ssId}`,
    });
    assert.equal(
      ssRes.status,
      404,
      "Metadata-only novels with 0 chapters are correctly not eligible for public catalog per publicEligibility policy",
    );

    // Shadow Slave chapter read must also return 404 (honest no fake body)
    const ssChRes = await h.request({
      method: "GET",
      path: `/api/v1/reading/works/${ssId}/chapters/1`,
    });
    assert.equal(
      ssChRes.status,
      404,
      "Shadow slave chapter 1 must return 404 (no fake bodies)",
    );
  } finally {
    await h.close();
  }
});

test("slugifyTag and buildNovelInventory normalize tag slugs consistently and runDevSeed links novel tags", async () => {
  assert.equal(slugifyTag("Anti-Hero (Main)"), "anti-hero-main");
  assert.equal(slugifyTag("Plot/Scheme"), "plot-scheme");

  const inv = await buildNovelInventory();
  const lotm = inv.novels.get("lord-of-the-mysteries");
  assert.ok(lotm, "Lord of the Mysteries must exist in inventory");
  assert.ok(lotm.tags.length > 0, "Lord of the Mysteries must include tags");
  for (const t of lotm.tags) {
    assert.ok(
      inv.taxonomies.has(`tag:${t.slug}`),
      `Tag ${t.slug} must exist in inventory taxonomies`,
    );
  }

  const insertedWorkTaxonomies: Array<{ workId: string; taxonomyId: string }> = [];
  const mockClient = {
    async query(sql: string, params: any[] = []) {
      if (sql.includes("INSERT INTO taxonomies")) {
        return { rows: [{ id: params[0] }] };
      }
      if (sql.includes("INSERT INTO users")) {
        return { rows: [{ id: params[0] }] };
      }
      if (sql.includes("INSERT INTO authors")) {
        return { rows: [{ id: params[0] }] };
      }
      if (sql.includes("INSERT INTO media_assets")) {
        return { rows: [{ id: params[0] }] };
      }
      if (sql.includes("INSERT INTO works")) {
        return { rows: [{ id: params[0] }] };
      }
      if (sql.includes("INSERT INTO work_taxonomies")) {
        insertedWorkTaxonomies.push({ workId: params[0], taxonomyId: params[1] });
        return { rows: [] };
      }
      return { rows: [] };
    },
  };

  const novelSlug = "tag-link-novel";
  const authorSlug = "tag-link-author";
  const genreTaxId = deterministicId("taxonomy", "genre:fantasy");
  const tagTaxId = deterministicId("taxonomy", "tag:anti-hero-main");
  const testInventory = {
    novels: new Map([
      [
        novelSlug,
        {
          slug: novelSlug,
          title: "Tag Link Novel",
          primaryAuthorSlug: authorSlug,
          synopsis: "Synopsis",
          status: "releasing",
          type: "Novel",
          coverPath: "assets/chikari-novels/860.webp",
          rawSource: {},
          totalSourceChapters: 0,
          chaptersWithBody: [],
          genres: [{ slug: "fantasy", name: "Fantasy" }],
          tags: [{ slug: "anti-hero-main", name: "Anti-Hero (Main)" }],
          coverMetadata: await extractRealAssetMetadata("assets/chikari-novels/860.webp"),
        },
      ],
    ]),
    taxonomies: new Map([
      ["genre:fantasy", { kind: "genre", slug: "fantasy", name: "Fantasy" }],
      ["tag:anti-hero-main", { kind: "tag", slug: "anti-hero-main", name: "Anti-Hero (Main)" }],
    ]),
    authors: new Map([
      [authorSlug, { slug: authorSlug, name: "Tag Link Author" }],
    ]),
  };

  await runDevSeed("postgresql://user:pass@127.0.0.1:54511/wire_public_20261117", {
    client: mockClient,
    noCommit: true,
    inventory: testInventory as any,
  });

  const expectedWorkId = deterministicId("work", `novel:${novelSlug}`);
  assert.deepEqual(insertedWorkTaxonomies, [
    { workId: expectedWorkId, taxonomyId: genreTaxId },
    { workId: expectedWorkId, taxonomyId: tagTaxId },
  ]);
});
