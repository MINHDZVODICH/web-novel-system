import type { HttpHarness } from "./http-harness";
export const testTerms = [
  { tag: "h1", text: "Test author terms" },
  { tag: "p", text: "Fixture only. Not production policy." },
];
export async function seedTestTerms(h: HttpHarness, version = 1) {
  await h.db.$transaction(async (tx) => {
    await tx.policyDocument.upsert({
      where: { slug: "author-terms" },
      create: { slug: "author-terms", version, blocks: testTerms },
      update: { version, blocks: testTerms },
    });
    await tx.policyRevision.upsert({
      where: { slug_version: { slug: "author-terms", version } },
      create: { slug: "author-terms", version, blocks: testTerms },
      update: {},
    });
  });
}
