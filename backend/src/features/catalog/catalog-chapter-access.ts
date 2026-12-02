import { Prisma } from "@prisma/client";
import { publicEligibility } from "./public-work-policy";
import { publicPredicate } from "./catalog.repository";
import { Injectable } from "@nestjs/common";
import type { DbTx } from "../../core/database/database.service";
import type { ChapterWorkAccess } from "../../shared/contracts/chapters";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
@Injectable()
export class CatalogChapterAccess implements ChapterWorkAccess {
  async findPublic(tx: DbTx, workId: string) {
    const rows=await tx.$queryRaw<any[]>(Prisma.sql`SELECT w.id FROM works w WHERE w.id=${workId}::uuid AND ${publicEligibility("w")}`);
    return rows.length?tx.work.findUnique({where:{id:workId}}):null;
  }
  findReadable(tx: DbTx, userId: string | null, workId: string) {
    return tx.work.findFirst({
      where: {
        id: workId,
        deletedAt: null,
        locked: false,
        OR: [...(userId ? [{ ownerId: userId }] : []), publicPredicate],
      },
    });
  }
  async lockOwned(tx: DbTx, userId: string, workId: string) {
    await tx.$queryRaw`SELECT id FROM works WHERE id=${workId}::uuid FOR UPDATE`;
    const w = await tx.work.findUnique({ where: { id: workId } });
    if (!w || w.ownerId !== userId || w.deletedAt || w.locked)
      throw new ApiFailure(404, "WORK_404", "Story not found.");
    return w;
  }
  async applyChange(
    tx: DbTx,
    workId: string,
    c: {
      chapterDelta: number;
      publishedDelta: number;
      publicationTime?: Date;
      updatedAt: Date;
    },
  ) {
    const w = await tx.work.findUniqueOrThrow({ where: { id: workId } });
    const first = w.publishedChapterCount === 0 && c.publishedDelta > 0;
    await tx.work.update({
      where: { id: workId },
      data: {
        chapterCount: { increment: c.chapterDelta },
        publishedChapterCount: { increment: c.publishedDelta },
        version: { increment: 1 },
        updatedAt: c.updatedAt,
        ...(first
          ? {
              status: "releasing",
              visibility: "public",
              firstPublishedAt: c.publicationTime,
              releaseYear: c.publicationTime?.getUTCFullYear(),
            }
          : {}),
      },
    });
  }
}
