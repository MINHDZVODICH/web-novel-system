import type { PrismaClient } from "@prisma/client";
export const blocks = [
  { tag: "h1", text: "Database rules sentinel" },
  { tag: "p", text: "Read from PostgreSQL." },
];
export async function backupPolicies(db: PrismaClient) {
  const documents = await db.policyDocument.findMany({
    where: { slug: { in: ["rules", "privacy"] } },
  });
  const revisions = await db.policyRevision.findMany({
    where: { slug: { in: ["rules", "privacy"] } },
  });
  return async () =>
    db.$transaction(async (tx) => {
      await tx.policyRevision.deleteMany({
        where: { slug: { in: ["rules", "privacy"] } },
      });
      await tx.policyDocument.deleteMany({
        where: { slug: { in: ["rules", "privacy"] } },
      });
      for (const data of documents)
        await tx.policyDocument.create({ data: data as any });
      for (const data of revisions)
        await tx.policyRevision.create({ data: data as any });
    });
}
export async function putPolicy(
  db: PrismaClient,
  slug = "rules",
  content: any = blocks,
  version = 1,
) {
  return db.policyDocument.upsert({
    where: { slug },
    create: { slug, blocks: content, version },
    update: { blocks: content, version },
  });
}
