import { isDeepStrictEqual } from "node:util";
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { assertTestDatabase } from "../helpers/test-database";
export async function restoreBackup(db: PrismaClient, file: string) {
  const saved = JSON.parse(readFileSync(file, "utf8"));
  if (saved.database !== new URL(process.env.TEST_DATABASE_URL!).pathname)
    throw new Error("Fixture database mismatch");
  await db.$transaction(async (tx) => {
    await tx.policyRevision.deleteMany({
      where: { slug: { in: ["rules", "privacy"] } },
    });
    await tx.policyDocument.deleteMany({
      where: { slug: { in: ["rules", "privacy"] } },
    });
    for (const row of saved.documents) {
      if (!["rules", "privacy"].includes(row.slug))
        throw new Error("Invalid backup slug");
      await tx.policyDocument.create({
        data: { ...row, updatedAt: new Date(row.updatedAt) },
      });
    }
    for (const row of saved.revisions) {
      if (!["rules", "privacy"].includes(row.slug))
        throw new Error("Invalid backup slug");
      await tx.policyRevision.create({
        data: { ...row, createdAt: new Date(row.createdAt) },
      });
    }
  });
}
async function main() {
  assertTestDatabase(process.env.TEST_DATABASE_URL);
  const [command, file] = process.argv.slice(2);
  const backup = JSON.parse(readFileSync(file, "utf8"));
  if (backup.database !== new URL(process.env.TEST_DATABASE_URL).pathname)
    throw new Error("Fixture database mismatch");
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.TEST_DATABASE_URL }),
  });
  try {
    if (command === "restore") {
      await restoreBackup(db, file);
      console.log(JSON.stringify({ restored: true }));
    } else if (command === "verify-restored") {
      const documents = await db.policyDocument.findMany({
        where: { slug: { in: ["rules", "privacy"] } },
      });
      const revisions = await db.policyRevision.findMany({
        where: { slug: { in: ["rules", "privacy"] } },
      });
      const ordered = (rows: any[]) =>
        JSON.parse(JSON.stringify(rows)).sort((a: any, b: any) =>
          (a.slug + ":" + a.version).localeCompare(b.slug + ":" + b.version),
        );
      if (
        !isDeepStrictEqual(ordered(documents), ordered(backup.documents)) ||
        !isDeepStrictEqual(ordered(revisions), ordered(backup.revisions))
      )
        throw new Error("Fixture restore differs from original");
      console.log(JSON.stringify({ verified: true }));
    } else if (command === "inspect")
      console.log(
        JSON.stringify({
          revisions: await db.policyRevision.count({
            where: { slug: { in: ["rules", "privacy"] } },
          }),
          authorTerms: await db.policyDocument.findUnique({
            where: { slug: "author-terms" },
          }),
          acceptances: await db.authorAcceptance.count(),
        }),
      );
    else if (command === "update-sentinel") {
      const result = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT slug FROM policy_documents WHERE slug='rules' FOR UPDATE`;
        const row = await tx.policyDocument.findUniqueOrThrow({
          where: { slug: "rules" },
        });
        const version = row.version + 1,
          title = "DB rules sentinel v" + version,
          blocks = [
            { tag: "h1", text: title },
            { tag: "p", text: "Database integration fixture only" },
          ];
        await tx.policyRevision.create({
          data: { slug: "rules", version, blocks },
        });
        await tx.policyDocument.update({
          where: { slug: "rules" },
          data: { version, blocks },
        });
        return { version, title };
      });
      console.log(JSON.stringify(result));
    } else throw new Error("Unknown fixture command");
  } finally {
    await db.$disconnect();
  }
}
if (require.main === module)
  main().catch(() => {
    console.error(
      "Policy test fixture command failed; check isolated database and backup path.",
    );
    process.exitCode = 1;
  });
