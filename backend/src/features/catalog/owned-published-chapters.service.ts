import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { CatalogRepository } from "./catalog.repository";
import {
  AUTHOR_READ_ACCESS,
  type AuthorReadAccess,
} from "../../shared/contracts/author-access";
import type { Principal } from "../../shared/contracts/auth";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
const schema = z
  .object({
    page: z.coerce.number().int().min(1).max(10000000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
@Injectable()
export class OwnedPublishedChaptersService {
  constructor(
    @Inject(CatalogRepository) readonly repo: CatalogRepository,
    @Inject(AUTHOR_READ_ACCESS) readonly reads: AuthorReadAccess,
  ) {}
  async list(p: Principal, id: string, query: unknown) {
    const parsed = schema.safeParse(query);
    if (!parsed.success)
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "Invalid chapter pagination.",
      );
    const { page, limit } = parsed.data;
    await this.reads.assertAllowed(p);
    return this.repo.db.transaction(async (tx) => {
      await tx.$executeRaw`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`;
      if (
        !(await tx.work.findFirst({
          where: { id, ownerId: p.userId, deletedAt: null, locked: false },
        }))
      )
        throw new ApiFailure(404, "WORK_404", "Story not found.");
      const count = await tx.chapter.count({
        where: {
          workId: id,
          publishedRevisionId: { not: null },
          publishedAt: { not: null },
        },
      });
      const rows = await tx.$queryRaw<
        { id: string; number: bigint; title: string; published_at: Date }[]
      >(
        Prisma.sql`SELECT c.id,c.number,r.title,c.published_at FROM chapters c JOIN chapter_revisions r ON r.id=c.published_revision_id WHERE c.work_id=${id}::uuid AND c.published_at IS NOT NULL ORDER BY c.number,c.id LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      );
      return {
        items: rows.map((r) => ({
          id: r.id,
          number: Number(r.number),
          title: r.title,
          publishedAt: r.published_at.toISOString(),
        })),
        total: count,
        page,
        limit,
        hasNext: page * limit < count,
      };
    });
  }
}
