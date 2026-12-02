import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createChapterFixture } from "./chapter-fixture";
export async function createPublishedFixture(
  medium: "novel" | "comic" = "novel",
) {
  const f = await createChapterFixture(medium);
  let content: any = {
    kind: "text",
    body: "A complete published chapter. ".repeat(25),
  };
  if (medium === "comic") {
    const id = randomUUID();
    await f.h.db.mediaAsset.create({
      data: {
        id,
        ownerId: f.session.user.id,
        workId: f.workId,
        policyVersion: 1,
        purpose: "chapter_page",
        sourceKey: `staging/${f.session.user.id}/${id}/page-1-5242880-40000000/upload`,
        declaredMime: "image/png",
        declaredSize: 100,
        state: "ready",
        sourceVersionId: "v1",
        verifiedObjectKey: `verified/${id}/page.png`,
        checksum: "a".repeat(64),
        width: 320,
        height: 240,
        mime: "image/png",
        sizeBytes: 100,
      },
    });
    content = {
      kind: "pages",
      pages: [{ clientPageId: randomUUID(), assetId: id, fileName: "1.png" }],
    };
  }
  const r = await f.createChapter({
    ...f.chapterInput,
    content,
    publication: { kind: "now", acceptedGuidelines: true },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const work = () => f.h.db.work.findUniqueOrThrow({ where: { id: f.workId } });
  return { ...f, content, chapter: r.body.data, work };
}
