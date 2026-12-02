import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { ChaptersRepository } from "./chapters.repository";
import { parse, querySchema } from "./chapters.dto";
import {
  CHAPTER_WORK_ACCESS,
  type ChapterWorkAccess,
} from "../../shared/contracts/chapters";
import {
  PUBLISHED_READING_ACCESS,
  type PublishedReadingAccess,
} from "../../shared/contracts/published-reading";
import {
  MEDIA_URL_ACCESS,
  type MediaUrlAccess,
} from "../../shared/contracts/media";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import type { DbTx } from "../../core/database/database.service";
const notFound = () => new ApiFailure(404, "CHAPTER_404", "Chapter not found.");
const modeSchema = z.enum(["safe", "all"]).default("safe");
@Injectable()
export class ChapterReadService {
  constructor(
    @Inject(ChaptersRepository) readonly repo: ChaptersRepository,
    @Inject(CHAPTER_WORK_ACCESS) readonly works: ChapterWorkAccess,
    @Inject(MEDIA_URL_ACCESS) readonly media: MediaUrlAccess,
    @Inject(PUBLISHED_READING_ACCESS)
    private readonly published: PublishedReadingAccess,
  ) {}
  private async allowed(tx: DbTx, id: string, mode: "safe" | "all") {
    const w = await this.works.findPublic(tx, id);
    if (!w) return false;
    return (
      mode === "all" ||
      (
        await tx.work.findUnique({
          where: { id },
          select: { effectiveContentRating: true },
        })
      )?.effectiveContentRating === "safe"
    );
  }
  async list(workId: string, raw: unknown) {
    const q = parse(
      querySchema.omit({ state: true }).extend({ contentMode: modeSchema }),
      raw,
    );
    const result = await this.repo.db.transaction(async (tx) => {
      await tx.$executeRaw`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`;
      if (!(await this.allowed(tx, workId, q.contentMode))) throw notFound();
      const where = Prisma.sql`FROM chapters c JOIN chapter_revisions r ON r.id=c.published_revision_id WHERE c.work_id=${workId}::uuid AND c.published_at IS NOT NULL AND r.title ILIKE ${"%" + q.q.replace(/[\\%_]/g, "\\$&") + "%"}`;
      const rows = await tx.$queryRaw<any[]>(
          Prisma.sql`SELECT c.id,c.work_id AS "workId",c.number,r.title,c.published_at AS "publishedAt" ${where} ORDER BY c.number ${q.direction === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`} LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
        ),
        [count] = await tx.$queryRaw<{ n: bigint }[]>(
          Prisma.sql`SELECT count(*) AS n ${where}`,
        );
      return {
        items: rows.map((r) => ({
          ...r,
          number: Number(r.number),
          publishedAt: r.publishedAt.toISOString(),
        })),
        page: q.page,
        limit: q.limit,
        total: Number(count.n),
        hasNext: q.page * q.limit < Number(count.n),
      };
    });
    if (!(await this.allowed(this.repo.db.client, workId, q.contentMode)))
      throw notFound();
    return result;
  }
  private async load(
    workId: string,
    selector: { id: string } | { number: number },
    rawMode: unknown,
  ) {
    const mode = parse(modeSchema, rawMode);
    const snapshot = await this.repo.db.transaction(async (tx) => {
      await tx.$executeRaw`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`;
      return this.published.read(tx, workId, selector, mode);
    });
    if (!snapshot) throw notFound();
    const pages = await Promise.all(
      snapshot.assetIds.map((id) =>
        this.media.access(null, id).then((r) => r.url),
      ),
    );
    if (!(await this.allowed(this.repo.db.client, workId, mode)))
      throw notFound();
    const { assetIds, revisionId, ...data } = snapshot;
    return { ...data, pages };
  }
  get(workId: string, id: string, mode?: unknown) {
    return this.load(workId, { id }, mode);
  }
  getNumber(workId: string, number: unknown, mode?: unknown) {
    const n = parse(
      z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
      number,
    );
    return this.load(workId, { number: n }, mode);
  }
}
