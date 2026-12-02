import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";
import {
  S3Client,
  GetBucketVersioningCommand,
  GetPublicAccessBlockCommand,
} from "@aws-sdk/client-s3";
import { SQSClient, GetQueueAttributesCommand } from "@aws-sdk/client-sqs";
import { createPrivateKey } from "node:crypto";
import { assertTestDatabase } from "../test/helpers/test-database";
import { loadConfig } from "../src/config/env";
export async function checkUc31Environment(
  options: { env?: NodeJS.ProcessEnv; probe?: () => Promise<void> } = {},
) {
  const env = options.env || process.env,
    checks: { name: string; ok: boolean; detail: string }[] = [];
  const add = (name: string, ok: boolean, detail: string) =>
    checks.push({ name, ok, detail });
  const url = env.TEST_DATABASE_URL || env.DATABASE_URL;
  let isolated = true;
  try {
    assertTestDatabase(url);
    if (env.DATABASE_URL && env.DATABASE_URL !== url)
      throw new Error("Mismatch");
  } catch {
    isolated = false;
  }
  add(
    "isolated test database",
    isolated,
    isolated
      ? "Isolated *_test database selected."
      : "A matching DATABASE_URL/TEST_DATABASE_URL ending in _test is required.",
  );
  let configValid = true;
  try {
    loadConfig({ ...env, DATABASE_URL: url });
  } catch {
    configValid = false;
  }
  add(
    "application configuration",
    configValid,
    configValid
      ? "Origin and signing configuration are valid."
      : "Check DATABASE_URL, WEB_ORIGIN and a non-placeholder JWT_SIGNING_KEY.",
  );
  const media = !!(
    env.AWS_REGION &&
    env.S3_MEDIA_BUCKET &&
    env.MEDIA_RESULT_QUEUE_URL &&
    env.MEDIA_VERIFY_QUEUE_URL &&
    env.CLOUDFRONT_MEDIA_DOMAIN &&
    env.CLOUDFRONT_KEY_PAIR_ID &&
    env.CLOUDFRONT_PRIVATE_KEY
  );
  add(
    "media configuration",
    media,
    media
      ? "Media configuration is present; resource probes follow."
      : "Private S3, both queues and CloudFront signing configuration are required.",
  );
  let approved = false;
  const file = resolve(__dirname, "../content/author-terms.json");
  try {
    if (existsSync(file)) {
      const terms = JSON.parse(readFileSync(file, "utf8"));
      approved =
        terms.approved === true &&
        terms.version === 1 &&
        Array.isArray(terms.blocks) &&
        terms.blocks.length > 0 &&
        terms.blocks[0].tag === "h1";
    }
  } catch {
    /* Safe failure below. */
  }
  add(
    "approved author terms",
    approved,
    approved
      ? "Approved policy content exists."
      : "Review the proposed terms; no approved policy content is present.",
  );
  if (isolated && configValid && media && approved) {
    try {
      if (options.probe) await options.probe();
      else {
        const pool = new Pool({
          connectionString: url,
          connectionTimeoutMillis: 2000,
          query_timeout: 2000,
        });
        try {
          const rows = await pool.query(
            "SELECT (SELECT count(*) FROM taxonomies WHERE kind='genre') AS genres, (SELECT version FROM policy_documents WHERE slug='author-terms') AS terms, to_regclass('password_credentials') AS credentials",
          );
          if (
            Number(rows.rows[0]?.genres) < 1 ||
            Number(rows.rows[0]?.terms) < 1 ||
            !rows.rows[0]?.credentials
          )
            throw new Error("Seed missing");
        } finally {
          await pool.end();
        }
        if (
          createPrivateKey(env.CLOUDFRONT_PRIVATE_KEY!.replace(/\\n/g, "\n"))
            .asymmetricKeyType !== "rsa"
        )
          throw new Error("Invalid signer key");
        const s3 = new S3Client({ region: env.AWS_REGION, maxAttempts: 1 }),
          sqs = new SQSClient({ region: env.AWS_REGION, maxAttempts: 1 });
        try {
          const versioning = await s3.send(
            new GetBucketVersioningCommand({ Bucket: env.S3_MEDIA_BUCKET }),
          );
          if (versioning.Status !== "Enabled")
            throw new Error("Versioning required");
          const publicAccess = await s3.send(
            new GetPublicAccessBlockCommand({ Bucket: env.S3_MEDIA_BUCKET }),
          );
          if (
            !Object.values(
              publicAccess.PublicAccessBlockConfiguration || {},
            ).every(Boolean) ||
            Object.keys(publicAccess.PublicAccessBlockConfiguration || {})
              .length !== 4
          )
            throw new Error("Private bucket required");
          for (const QueueUrl of [
            env.MEDIA_RESULT_QUEUE_URL,
            env.MEDIA_VERIFY_QUEUE_URL,
          ]) {
            const r = await sqs.send(
              new GetQueueAttributesCommand({
                QueueUrl,
                AttributeNames: ["RedrivePolicy"],
              }),
            );
            if (!r.Attributes?.RedrivePolicy) throw new Error("DLQ required");
          }
        } finally {
          s3.destroy();
          sqs.destroy();
        }
      }
      add(
        "resource and read-permission probes",
        true,
        "Database seeds and AWS resource reads passed. Write permissions and image delivery must pass the live suite.",
      );
    } catch {
      add(
        "resource and read-permission probes",
        false,
        "Database seed, AWS credentials/permissions, private bucket versioning, queues or signer validation failed. No resource was created.",
      );
    }
  } else
    add(
      "resource and read-permission probes",
      false,
      "Blocked by missing or invalid prerequisites; no AWS calls were made.",
    );
  return { checks };
}
if (require.main === module)
  checkUc31Environment()
    .then((r) => {
      for (const c of r.checks)
        console.log(
          (c.ok ? "PASS" : "BLOCKED") + " " + c.name + ": " + c.detail,
        );
      if (r.checks.some((c) => !c.ok)) process.exitCode = 1;
    })
    .catch(() => {
      console.error("UC3.1 environment check failed.");
      process.exitCode = 1;
    });
