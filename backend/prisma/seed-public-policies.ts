import type { PrismaClient, Prisma } from "@prisma/client";
import { isDeepStrictEqual } from "node:util";
import { parsePolicyDocument } from "../src/features/policies/policy-document";
const slugs = ["rules", "privacy"] as const;
export async function seedPublicPolicies(
  db: PrismaClient,
  content: unknown,
): Promise<{
  created: ("rules" | "privacy")[];
  unchanged: ("rules" | "privacy")[];
}> {
  if (
    !content ||
    typeof content !== "object" ||
    Array.isArray(content) ||
    Object.keys(content).sort().join(",") !== "privacy,rules"
  )
    throw new Error("Expected Rules and Privacy policy blocks.");
  const source = content as Record<string, unknown>;
  for (const slug of slugs)
    parsePolicyDocument(
      { slug, version: 1, blocks: source[slug], updatedAt: new Date() },
      slug,
    );
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('policies:seed-public',0))`;
      const created: ("rules" | "privacy")[] = [],
        unchanged: ("rules" | "privacy")[] = [];
      for (const slug of slugs) {
        // Preserve current policy and its immutable revision, even when seed text differs.
        await tx.$queryRaw`SELECT slug FROM policy_documents WHERE slug=${slug} FOR SHARE`;
        const existing = await tx.policyDocument.findUnique({
          where: { slug },
        });
        if (existing) {
          parsePolicyDocument(existing, slug);
          const revision = await tx.policyRevision.findUnique({
            where: { slug_version: { slug, version: existing.version } },
          });
          if (!revision || !isDeepStrictEqual(existing.blocks, revision.blocks))
            throw new Error(
              "Current policy revision is inconsistent; no policies were seeded.",
            );
          unchanged.push(slug);
        } else {
          const blocks = source[slug] as Prisma.InputJsonValue;
          await tx.policyDocument.create({
            data: { slug, version: 1, blocks },
          });
          await tx.policyRevision.create({
            data: { slug, version: 1, blocks },
          });
          created.push(slug);
        }
      }
      return { created, unchanged };
    },
    { maxWait: 5000, timeout: 10000 },
  );
}
