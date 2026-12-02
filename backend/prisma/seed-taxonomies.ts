import { readFileSync } from "node:fs";
import type { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
export async function seedTaxonomies(db: PrismaClient) {
  const seed = JSON.parse(readFileSync("content/taxonomies.json", "utf8"));
  await db.$transaction(async (tx) => {
    for (const item of seed.items) {
      const h = createHash("sha256")
        .update("chikari-taxonomy:" + item.kind + ":" + item.slug)
        .digest("hex");
      const id =
        h.slice(0, 8) +
        "-" +
        h.slice(8, 12) +
        "-5" +
        h.slice(13, 16) +
        "-8" +
        h.slice(17, 20) +
        "-" +
        h.slice(20, 32);
      await tx.taxonomy.upsert({
        where: { kind_slug: { kind: item.kind, slug: item.slug } },
        create: { id, ...item, version: seed.version },
        update: {},
      });
    }
  });
}
