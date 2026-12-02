import { seedTaxonomies } from "./seed-taxonomies";
import { readFileSync, existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
async function main() {
  const file = "content/author-terms.json";
  const taxonomyOnly = process.argv.includes("--taxonomy-only");
  if (!taxonomyOnly && !existsSync(file))
    throw new Error(
      "Approved author terms are required. Review content/author-terms.proposed.json before creating author-terms.json.",
    );
  const content = taxonomyOnly ? null : JSON.parse(readFileSync(file, "utf8"));
  if (
    !taxonomyOnly &&
    (content.approved !== true ||
      content.version !== 1 ||
      !Array.isArray(content.blocks) ||
      content.blocks[0]?.tag !== "h1")
  )
    throw new Error("Approved author terms v1 are required.");
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    await seedTaxonomies(db);
    if (taxonomyOnly) {
      console.log(
        "Taxonomy seed complete; policy acceptance remains disabled without approved terms.",
      );
      return;
    }
    await db.$transaction(async (tx) => {
      await tx.policyDocument.upsert({
        where: { slug: "author-terms" },
        create: { slug: "author-terms", version: 1, blocks: content.blocks },
        update: {},
      });
      await tx.policyRevision.upsert({
        where: { slug_version: { slug: "author-terms", version: 1 } },
        create: { slug: "author-terms", version: 1, blocks: content.blocks },
        update: {},
      });
    });
    console.log("Approved author terms seed complete.");
  } finally {
    await db.$disconnect();
  }
}
main().catch(() => {
  console.error(
    "Policy seed failed. Check approved content and database configuration.",
  );
  process.exitCode = 1;
});
