import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { DbTx } from "../../core/database/database.service";
import {
  PUBLIC_READER_ACCESS,
  type PublicReaderAccess,
} from "../../shared/contracts/reader-access";
import {
  CHAPTER_WORK_ACCESS,
  type ChapterWorkAccess,
  type DraftInput,
} from "../../shared/contracts/chapters";
import type {
  PublishedReadingAccess,
  PublishedReadingSnapshot,
  ChapterLink,
} from "../../shared/contracts/published-reading";
@Injectable()
export class ChaptersPublishedReadingAccess implements PublishedReadingAccess {
  constructor(
    @Inject(PUBLIC_READER_ACCESS) private readonly access: PublicReaderAccess,
    @Inject(CHAPTER_WORK_ACCESS) private readonly works: ChapterWorkAccess,
  ) {}
  async lockPublished(tx: DbTx, workId: string, chapterId: string) {
    const work = await this.access.lockPublic(tx, workId);
    if (!work) return null;
    const [c] = await tx.$queryRaw<
      { id: string; revisionId: string }[]
    >`SELECT id,published_revision_id AS "revisionId" FROM chapters WHERE id=${chapterId}::uuid AND work_id=${workId}::uuid AND published_at IS NOT NULL AND published_revision_id IS NOT NULL FOR SHARE`;
    return c ? { ...c, ownerId: work.ownerId } : null;
  }
  async read(
    tx: DbTx,
    workId: string,
    selector: { id: string } | { number: number },
    mode: "safe" | "all" = "all",
  ): Promise<PublishedReadingSnapshot | null> {
    const w = await this.works.findPublic(tx, workId);
    if (!w) return null;
    const rating = await tx.work.findUnique({
      where: { id: workId },
      select: { effectiveContentRating: true },
    });
    if (mode === "safe" && rating?.effectiveContentRating !== "safe")
      return null;
    const c = await tx.chapter.findFirst({
      where: {
        workId,
        ...("id" in selector
          ? { id: selector.id }
          : { number: BigInt(selector.number) }),
        publishedAt: { not: null },
        publishedRevisionId: { not: null },
      },
    });
    if (!c) return null;
    const r = await tx.chapterRevision.findUniqueOrThrow({
        where: { id: c.publishedRevisionId! },
      }),
      content = r.content as DraftInput["content"];
    if ((w.medium === "novel") !== (content.kind === "text")) return null;
    const links = async (previous: boolean): Promise<ChapterLink | null> => {
      const [n] = await tx.$queryRaw<ChapterLink[]>(
        Prisma.sql`SELECT c.id,c.work_id AS "workId",c.number,r.title,c.published_at AS "publishedAt" FROM chapters c JOIN chapter_revisions r ON r.id=c.published_revision_id WHERE c.work_id=${workId}::uuid AND c.published_at IS NOT NULL AND c.number ${previous ? Prisma.sql`<` : Prisma.sql`>`} ${c.number} ORDER BY c.number ${previous ? Prisma.sql`DESC` : Prisma.sql`ASC`} LIMIT 1`,
      );
      return n
        ? {
            ...n,
            number: Number(n.number),
            publishedAt: new Date(n.publishedAt).toISOString(),
          }
        : null;
    };
    const assetIds =
      content.kind === "pages" ? content.pages.map((p) => p.assetId) : [];
    if (assetIds.some((id) => !id)) return null;
    return {
      id: c.id,
      workId,
      number: Number(c.number),
      title: r.title,
      publishedAt: c.publishedAt!.toISOString(),
      medium: w.medium as "novel" | "comic",
      revision: r.sequence,
      revisionId: r.id,
      body: content.kind === "text" ? content.body : null,
      assetIds: assetIds as string[],
      previous: await links(true),
      next: await links(false),
    };
  }
}
