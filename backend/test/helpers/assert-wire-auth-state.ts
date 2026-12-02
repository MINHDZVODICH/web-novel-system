import { Client } from "pg";
import { assertTestDatabase } from "./test-database";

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
    url.pathname !== "/wire_auth_20261117_test"
  ) {
    console.error("Invalid TEST_DATABASE_URL structure for wire_auth");
    process.exit(1);
  }

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const validRoles = ["member", "admin"];

  let exitCode = 0;
  let resultJson: string | null = null;
  const client = new Client({ connectionString: dbUrl });
  await client.connect();
  try {
    if (process.argv[2] === "--set-role") {
      const targetId = process.argv[3];
      const role = process.argv[4];
      if (!targetId || !uuidRegex.test(targetId)) {
        console.error("Usage: assert-wire-auth-state --set-role <uuid> <member|admin>");
        exitCode = 1;
      } else if (!role || !validRoles.includes(role)) {
        console.error(`assert-wire-auth-state: role must be one of: ${validRoles.join(", ")}`);
        exitCode = 1;
      } else {
        const updateRes = await client.query(
          "UPDATE users SET role = $1, version = version + 1 WHERE id = $2::uuid RETURNING id, username, role, version",
          [role, targetId],
        );
        if (updateRes.rows.length === 0) {
          console.error(`User with id ${targetId} not found`);
          exitCode = 2;
        } else {
          resultJson = JSON.stringify({ success: true, updated: updateRes.rows[0] });
        }
      }
    } else if (process.argv[2] === "--bump-version") {
      const targetId = process.argv[3];
      if (!targetId || !uuidRegex.test(targetId)) {
        console.error("Usage: assert-wire-auth-state --bump-version <uuid>");
        exitCode = 1;
      } else {
        const updateRes = await client.query(
          "UPDATE users SET version = version + 1 WHERE id = $1::uuid RETURNING id, username, version",
          [targetId],
        );
        if (updateRes.rows.length === 0) {
          console.error(`User with id ${targetId} not found`);
          exitCode = 2;
        } else {
          resultJson = JSON.stringify({ success: true, updated: updateRes.rows[0] });
        }
      }
    } else if (process.argv[2] === "--cleanup") {
      const targets = process.argv.slice(3);
      const ids: string[] = [];
      for (const t of targets) {
        if (uuidRegex.test(t)) {
          ids.push(t);
        } else {
          console.error(`assert-wire-auth-state: invalid non-UUID target for cleanup: ${t}`);
          exitCode = 1;
        }
      }
      if (exitCode === 0 && ids.length > 0) {
        await client.query("BEGIN");
        try {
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
          await client.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [ids]);
          await client.query("COMMIT");
          resultJson = JSON.stringify({ success: true, cleanedIds: ids });
        } catch (err) {
          await client.query("ROLLBACK");
          throw err;
        }
      } else if (exitCode === 0) {
        resultJson = JSON.stringify({ success: true, cleanedIds: [] });
      }
    } else {
      const target = process.argv[2];
      if (!target) {
        console.error("target (UUID or username) argument is required");
        exitCode = 1;
      } else {
        const isUuid = uuidRegex.test(target);
        const userRes = await client.query(
          isUuid
            ? "SELECT id, username, identity_state, credential_state, status, role, version, credential_generation FROM users WHERE id = $1::uuid"
            : "SELECT id, username, identity_state, credential_state, status, role, version, credential_generation FROM users WHERE username_key = $1",
          [isUuid ? target : target.toLowerCase()],
        );

        if (userRes.rows.length === 0) {
          console.error(`User ${target} not found in database`);
          exitCode = 2;
        } else {
          const user = userRes.rows[0];
          const opsRes = await client.query(
            "SELECT phase, state FROM credential_operations WHERE user_id = $1",
            [user.id],
          );
          const resetRes = await client.query(
            "SELECT id, claimed_at, used_at FROM password_reset_tokens WHERE user_id = $1",
            [user.id],
          );
          const outboxRes = await client.query(
            "SELECT id, type, dispatched_at, last_error FROM outbox_events WHERE aggregate_id = $1",
            [user.id],
          );

          const result = {
            user: {
              id: user.id,
              username: user.username,
              identity_state: user.identity_state,
              credential_state: user.credential_state,
              status: user.status,
              role: user.role,
              version: user.version,
              credential_generation: user.credential_generation,
            },
            credentialOperations: opsRes.rows.map((row) => ({
              phase: row.phase,
              state: row.state,
            })),
            passwordResetTokens: resetRes.rows.map((row) => ({
              id: row.id,
              claimed_at: row.claimed_at,
              used_at: row.used_at,
            })),
            outboxEvents: outboxRes.rows.map((row) => ({
              id: row.id,
              type: row.type,
              dispatched_at: row.dispatched_at,
              last_error: row.last_error,
            })),
          };

          resultJson = JSON.stringify(result);
        }
      }
    }
  } finally {
    await client.end();
  }

  if (resultJson) {
    console.log(resultJson);
  }
  process.exitCode = exitCode;
}

main().catch((err) => {
  console.error("assert-wire-auth-state error:", err?.message || err);
  process.exit(1);
});
