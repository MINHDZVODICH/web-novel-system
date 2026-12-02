import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { S3MediaStorage } from "../../src/core/storage/s3-media-storage";
import { loadConfig } from "../../src/config/env";
import { assertTestDatabase } from "../helpers/test-database";
export async function cleanupLiveUsers(db: PrismaClient, ids: string[]) {
  assertTestDatabase(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL);
  const users = await db.user.findMany({ where: { id: { in: ids } } });
  if (users.some((u) => !u.username.startsWith("uc31")))
    throw new Error("Cleanup accepts only disposable UC3.1 identities");
  const ownerIds = users.map((u) => u.id),
    works = await db.work.findMany({ where: { ownerId: { in: ownerIds } } });
  await db.$transaction(async (tx) => {
    await tx.user.updateMany({
      where: { id: { in: ownerIds } },
      data: { status: "locked" },
    });
    await tx.refreshFamily.updateMany({
      where: { userId: { in: ownerIds } },
      data: { revokedAt: new Date() },
    });
    await tx.mediaReference.deleteMany({
      where: { workId: { in: works.map((w) => w.id) } },
    });
    await tx.work.updateMany({
      where: { id: { in: works.map((w) => w.id) } },
      data: { deletedAt: new Date(), visibility: "private" },
    });
  });
  const storage = new S3MediaStorage(loadConfig(process.env));
  const assets = await db.mediaAsset.findMany({
    where: { ownerId: { in: ownerIds } },
  });
  for (const a of assets) {
    try {
      if (a.verifiedObjectKey) {
        if (!a.verifiedObjectKey.startsWith("verified/" + a.id + "/"))
          throw new Error("Invalid test prefix");
        await storage.deleteVersion(a.verifiedObjectKey);
      }
      if (a.sourceVersionId) {
        if (!a.sourceKey.startsWith("staging/" + a.ownerId + "/" + a.id + "/"))
          throw new Error("Invalid test prefix");
        await storage.deleteVersion(a.sourceKey, a.sourceVersionId);
      }
      await db.mediaAsset.update({
        where: { id: a.id },
        data: { state: "deleted" },
      });
    } catch {
      console.error(
        "Live cover cleanup deferred to the retention worker; the test identity is locked.",
      );
    }
  }
  // Keep database receipts/tombstones for normal retention and duplicate queue deliveries.
}
async function main() {
  assertTestDatabase(process.env.DATABASE_URL);
  const args = process.argv.slice(2);
  if (!args.length) return;
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    const ids: string[] = [];
    for (const arg of args) {
      if (arg.startsWith("--username=uc31")) {
        const user = await db.user.findUnique({
          where: { usernameKey: arg.slice(11).toLowerCase() },
        });
        if (user) ids.push(user.id);
      } else if (/^[a-f0-9-]{36}$/i.test(arg)) ids.push(arg);
      else throw new Error("Invalid disposable identity selector");
    }
    await cleanupLiveUsers(db, ids);
  } finally {
    await db.$disconnect();
  }
}
if (require.main === module)
  main().catch(() => {
    console.error(
      "Disposable live-test cleanup failed. Review retained fixture IDs in the isolated test database.",
    );
    process.exitCode = 1;
  });
