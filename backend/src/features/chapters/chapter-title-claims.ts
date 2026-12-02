import type { DbTx } from "../../core/database/database.service";
export async function refreshChapterTitleClaims(tx: DbTx, id: string) {
  const c = await tx.chapter.findUniqueOrThrow({ where: { id } }),
    active = [
      c.draftRevisionId,
      c.publishedRevisionId,
      c.scheduledRevisionId,
    ].filter((x): x is string => !!x),
    rows = await tx.chapterRevision.findMany({
      where: { id: { in: active } },
      select: { titleKey: true },
    });
  await tx.chapterTitleClaim.deleteMany({
    where: { chapterId: id, titleKey: { notIn: rows.map((r) => r.titleKey) } },
  });
}
