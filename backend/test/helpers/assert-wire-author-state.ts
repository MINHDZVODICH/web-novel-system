import { Client } from "pg";
import { assertTestDatabase } from "./test-database";
import crypto from "node:crypto";

async function main() {
  const dbUrl = process.env.TEST_DATABASE_URL;
  if (!dbUrl) {
    console.error("TEST_DATABASE_URL is required in environment");
    process.exit(1);
  }
  assertTestDatabase(dbUrl);

  const url = new URL(dbUrl);
  if (
    url.protocol !== "postgresql:" ||
    (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") ||
    url.port !== "54511" ||
    (url.pathname !== "/wire_auth_20261117_test" &&
      url.pathname !== "/wire_author_20261117_test")
  ) {
    console.error("Invalid TEST_DATABASE_URL structure for wire_author");
    process.exit(1);
  }

  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  let exitCode = 0;
  let resultJson: string | null = null;
  const client = new Client({ connectionString: dbUrl });
  await client.connect();

  try {
    const cmd = process.argv[2];

    if (cmd === "--seed-author-terms") {
      // Reuse existing author-terms if present; initialize only if absent to preserve pre-existing rows
      const existing = await client.query(
        "SELECT slug, version, blocks FROM policy_documents WHERE slug = 'author-terms' LIMIT 1",
      );
      if (existing.rows.length > 0) {
        resultJson = JSON.stringify({
          success: true,
          version: existing.rows[0].version,
          initialized: false,
          reused: true,
        });
      } else {
        const testTerms = [
          { tag: "h1", text: "Standard Author Terms Agreement" },
          { tag: "p", text: "Author terms for publishing novel content." },
        ];
        await client.query("BEGIN");
        await client.query(
          `INSERT INTO policy_documents (slug, version, blocks, updated_at)
           VALUES ('author-terms', 1, $1::jsonb, NOW())
           ON CONFLICT (slug) DO NOTHING`,
          [JSON.stringify(testTerms)],
        );
        await client.query(
          `INSERT INTO policy_revisions (slug, version, blocks, created_at)
           VALUES ('author-terms', 1, $1::jsonb, NOW())
           ON CONFLICT (slug, version) DO NOTHING`,
          [JSON.stringify(testTerms)],
        );
        await client.query("COMMIT");
        resultJson = JSON.stringify({
          success: true,
          version: 1,
          initialized: true,
          reused: false,
        });
      }
    } else if (cmd === "--seed-ready-cover") {
      const userId = process.argv[3];
      if (!userId || !uuidRegex.test(userId)) {
        console.error("Usage: assert-wire-author-state --seed-ready-cover <user-uuid>");
        exitCode = 1;
      } else {
        const coverId = crypto.randomUUID();
        const sourceKey = `staging/${userId}/${coverId}/upload`;
        const verifiedKey = `verified/${coverId}/source-1.png`;
        const checksum = crypto.createHash("sha256").update("test-cover").digest("hex");

        await client.query(
          `INSERT INTO media_assets (
            id, owner_id, purpose, source_key, declared_mime, declared_size,
            state, source_version_id, verified_object_key, checksum,
            width, height, mime, size_bytes, ready_at, created_at
          ) VALUES (
            $1::uuid, $2::uuid, 'cover', $3, 'image/png', 1024,
            'ready', 'source-1', $4, $5,
            600, 800, 'image/png', 1024, NOW(), NOW()
          )`,
          [coverId, userId, sourceKey, verifiedKey, checksum],
        );
        resultJson = JSON.stringify({ success: true, coverId, ownerId: userId });
      }
    } else if (cmd === "--seed-novel") {
      const userId = process.argv[3];
      const coverId = process.argv[4];
      const title = process.argv[5] || "Aethelgard Legends";

      if (!userId || !uuidRegex.test(userId) || !coverId || !uuidRegex.test(coverId)) {
        console.error(
          "Usage: assert-wire-author-state --seed-novel <user-uuid> <cover-uuid> [title]",
        );
        exitCode = 1;
      } else {
        const workId = crypto.randomUUID();
        const slugSuffix = crypto.randomBytes(4).toString("hex");
        const slug = `aethelgard-legends-${slugSuffix}`;

        await client.query("BEGIN");

        // Ensure fantasy genre taxonomy exists
        let genreRes = await client.query(
          "SELECT id FROM taxonomies WHERE kind = 'genre' AND slug = 'fantasy' LIMIT 1",
        );
        let genreId: string;
        if (genreRes.rows.length === 0) {
          genreId = crypto.randomUUID();
          await client.query(
            `INSERT INTO taxonomies (id, kind, slug, name, minimum_content_rating, version)
             VALUES ($1::uuid, 'genre', 'fantasy', 'Fantasy', 'safe', 1)`,
            [genreId],
          );
        } else {
          genreId = genreRes.rows[0].id;
        }

        // Insert novel work with required title_key
        const titleKey = title.toLowerCase();
        await client.query(
          `INSERT INTO works (
            id, owner_id, cover_id, title, title_key, slug, synopsis, medium, type, release_year,
            status, visibility, version, chapter_count, published_chapter_count,
            effective_content_rating, declared_content_rating,
            creation_complete, locked, created_at, updated_at
          ) VALUES (
            $1::uuid, $2::uuid, $3::uuid, $4, $5, $6,
            'A legendary chronicle of adventure and ancient mysteries across the realms.',
            'novel', 'Novel', 2026,
            'draft', 'private', 1, 0, 0,
            'safe', 'safe',
            true, false, NOW(), NOW()
          )`,
          [workId, userId, coverId, title, titleKey, slug],
        );

        // Associate taxonomy
        await client.query(
          `INSERT INTO work_taxonomies (work_id, taxonomy_id)
           VALUES ($1::uuid, $2::uuid)
           ON CONFLICT DO NOTHING`,
          [workId, genreId],
        );

        // Associate media reference
        await client.query(
          `INSERT INTO media_references (work_id, asset_id)
           VALUES ($1::uuid, $2::uuid)
           ON CONFLICT DO NOTHING`,
          [workId, coverId],
        );

        await client.query("COMMIT");
        resultJson = JSON.stringify({
          success: true,
          workId,
          coverId,
          ownerId: userId,
          title,
          slug,
          version: 1,
        });
      }
    } else if (cmd === "--bump-work-version") {
      const workId = process.argv[3];
      const ownerId = process.argv[4];
      if (!workId || !uuidRegex.test(workId) || !ownerId || !uuidRegex.test(ownerId)) {
        console.error("Usage: assert-wire-author-state --bump-work-version <work-uuid> <owner-uuid>");
        exitCode = 1;
      } else {
        const updateRes = await client.query(
          "UPDATE works SET version = version + 1 WHERE id = $1::uuid AND owner_id = $2::uuid RETURNING id, owner_id, version",
          [workId, ownerId],
        );
        if (updateRes.rows.length === 0) {
          console.error(`Work with id ${workId} and owner ${ownerId} not found`);
          exitCode = 2;
        } else {
          resultJson = JSON.stringify({ success: true, updated: updateRes.rows[0] });
        }
      }
    } else if (cmd === "--get-work") {
      const workId = process.argv[3];
      if (!workId || !uuidRegex.test(workId)) {
        console.error("Usage: assert-wire-author-state --get-work <work-uuid>");
        exitCode = 1;
      } else {
        const res = await client.query(
          "SELECT id, owner_id, version, title, status FROM works WHERE id = $1::uuid",
          [workId],
        );
        if (res.rows.length === 0) {
          console.error(`Work with id ${workId} not found`);
          exitCode = 2;
        } else {
          resultJson = JSON.stringify({ success: true, work: res.rows[0] });
        }
      }
    } else if (cmd === "--assert-chapter") {
      const workId = process.argv[3];
      if (!workId || !uuidRegex.test(workId)) {
        console.error("Usage: assert-wire-author-state --assert-chapter <work-uuid>");
        exitCode = 1;
      } else {
        const res = await client.query(
          `SELECT c.id, c.work_id, c.number, c.version, c.draft_revision_id, c.published_revision_id, c.published_at,
                  cr.title AS draft_title, cr.content AS draft_content
           FROM chapters c
           LEFT JOIN chapter_revisions cr ON cr.id = c.draft_revision_id
           WHERE c.work_id = $1::uuid
           ORDER BY c.number ASC`,
          [workId],
        );
        resultJson = JSON.stringify({ success: true, chapters: res.rows });
      }
    } else if (cmd === "--cleanup") {
      const targets = process.argv.slice(3);
      const ids: string[] = [];
      for (const t of targets) {
        if (uuidRegex.test(t)) {
          ids.push(t);
        } else {
          console.error(`assert-wire-author-state: invalid non-UUID target for cleanup: ${t}`);
          exitCode = 1;
        }
      }
      if (exitCode === 0 && ids.length > 0) {
        await client.query("BEGIN");
        try {
          // 1. Delete chapter child references (including claims and receipts with FK to chapters)
          await client.query(
            "DELETE FROM chapter_title_claims WHERE work_id IN (SELECT id FROM works WHERE owner_id = ANY($1::uuid[]))",
            [ids],
          );
          await client.query(
            "DELETE FROM chapter_command_receipts WHERE work_id IN (SELECT id FROM works WHERE owner_id = ANY($1::uuid[])) OR actor_id = ANY($1::uuid[])",
            [ids],
          );
          await client.query(
            "DELETE FROM chapter_schedules WHERE chapter_id IN (SELECT id FROM chapters WHERE work_id IN (SELECT id FROM works WHERE owner_id = ANY($1::uuid[])))",
            [ids],
          );
          await client.query(
            "DELETE FROM chapter_page_slots WHERE revision_id IN (SELECT id FROM chapter_revisions WHERE chapter_id IN (SELECT id FROM chapters WHERE work_id IN (SELECT id FROM works WHERE owner_id = ANY($1::uuid[]))))",
            [ids],
          );
          await client.query(
            "DELETE FROM chapter_asset_references WHERE revision_id IN (SELECT id FROM chapter_revisions WHERE chapter_id IN (SELECT id FROM chapters WHERE work_id IN (SELECT id FROM works WHERE owner_id = ANY($1::uuid[]))))",
            [ids],
          );
          await client.query(
            "DELETE FROM reading_tickets WHERE work_id IN (SELECT id FROM works WHERE owner_id = ANY($1::uuid[])) OR chapter_id IN (SELECT id FROM chapters WHERE work_id IN (SELECT id FROM works WHERE owner_id = ANY($1::uuid[])))",
            [ids],
          );
          await client.query(
            "DELETE FROM reading_progress WHERE work_id IN (SELECT id FROM works WHERE owner_id = ANY($1::uuid[])) OR user_id = ANY($1::uuid[])",
            [ids],
          );
          await client.query(
            "DELETE FROM reading_history WHERE work_id IN (SELECT id FROM works WHERE owner_id = ANY($1::uuid[])) OR user_id = ANY($1::uuid[])",
            [ids],
          );
          await client.query(
            "DELETE FROM chapter_imports WHERE work_id IN (SELECT id FROM works WHERE owner_id = ANY($1::uuid[])) OR owner_id = ANY($1::uuid[])",
            [ids],
          );

          // 2. Delete chapter revisions (referencing chapters.id)
          await client.query(
            "DELETE FROM chapter_revisions WHERE chapter_id IN (SELECT id FROM chapters WHERE work_id IN (SELECT id FROM works WHERE owner_id = ANY($1::uuid[])))",
            [ids],
          );

          // 3. Delete chapters (referencing works.id)
          await client.query(
            "DELETE FROM chapters WHERE work_id IN (SELECT id FROM works WHERE owner_id = ANY($1::uuid[]))",
            [ids],
          );

          // 4. Delete work child references
          await client.query(
            "DELETE FROM work_taxonomies WHERE work_id IN (SELECT id FROM works WHERE owner_id = ANY($1::uuid[]))",
            [ids],
          );
          await client.query(
            "DELETE FROM media_references WHERE work_id IN (SELECT id FROM works WHERE owner_id = ANY($1::uuid[]))",
            [ids],
          );
          await client.query(
            "DELETE FROM create_receipts WHERE work_id IN (SELECT id FROM works WHERE owner_id = ANY($1::uuid[])) OR actor_id = ANY($1::uuid[])",
            [ids],
          );
          await client.query(
            "DELETE FROM work_authors WHERE work_id IN (SELECT id FROM works WHERE owner_id = ANY($1::uuid[]))",
            [ids],
          );
          await client.query(
            "DELETE FROM reading_receipts WHERE work_id IN (SELECT id FROM works WHERE owner_id = ANY($1::uuid[]))",
            [ids],
          );
          await client.query(
            "DELETE FROM user_work_states WHERE work_id IN (SELECT id FROM works WHERE owner_id = ANY($1::uuid[])) OR user_id = ANY($1::uuid[])",
            [ids],
          );

          // 5. Delete works (references media_assets.id via cover_id and users.id via owner_id)
          await client.query("DELETE FROM works WHERE owner_id = ANY($1::uuid[])", [ids]);

          // 6. Delete media assets (now that works.cover_id FK is cleared)
          await client.query("DELETE FROM media_assets WHERE owner_id = ANY($1::uuid[])", [ids]);

          // 7. Delete user child references
          await client.query("DELETE FROM author_acceptances WHERE user_id = ANY($1::uuid[])", [ids]);
          await client.query("DELETE FROM author_access WHERE user_id = ANY($1::uuid[])", [ids]);
          await client.query("DELETE FROM author_restrictions WHERE user_id = ANY($1::uuid[])", [ids]);
          await client.query("DELETE FROM status_warning_preferences WHERE user_id = ANY($1::uuid[])", [ids]);
          await client.query(
            "DELETE FROM refresh_tokens WHERE family_id IN (SELECT id FROM refresh_families WHERE user_id = ANY($1::uuid[]))",
            [ids],
          );
          await client.query("DELETE FROM refresh_families WHERE user_id = ANY($1::uuid[])", [ids]);
          await client.query("DELETE FROM password_reset_tokens WHERE user_id = ANY($1::uuid[])", [
            ids,
          ]);
          await client.query("DELETE FROM outbox_events WHERE aggregate_id = ANY($1::uuid[])", [ids]);
          await client.query(
            "DELETE FROM audit_logs WHERE actor_id = ANY($1::uuid[]) OR resource_id = ANY($2::text[])",
            [ids, ids],
          );
          await client.query("DELETE FROM credential_operations WHERE user_id = ANY($1::uuid[])", [
            ids,
          ]);

          // 8. Delete users
          await client.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [ids]);
          await client.query("COMMIT");
          resultJson = JSON.stringify({ success: true, cleanedUsers: ids });
        } catch (cleanupErr) {
          await client.query("ROLLBACK");
          throw cleanupErr;
        }
      }
    } else {
      console.error(`Unknown command: ${cmd}`);
      exitCode = 1;
    }
  } catch (err) {
    console.error("assert-wire-author-state error:", err);
    exitCode = 1;
  } finally {
    await client.end();
  }

  if (resultJson) {
    console.log(resultJson);
  }
  process.exit(exitCode);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
