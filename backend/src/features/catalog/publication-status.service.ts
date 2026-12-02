import { Inject, Injectable, Optional } from "@nestjs/common";
import { CatalogCacheService } from "./catalog-cache.service";
import { CatalogRepository, ownedInclude } from "./catalog.repository";
import { CatalogChapterAccess } from "./catalog-chapter-access";
import { OwnedWorkMapper } from "./owned-work.mapper";
import {
  AUTHOR_WRITE_ACCESS,
  type AuthorWriteAccess,
} from "../../shared/contracts/author-access";
import type { Principal } from "../../shared/contracts/auth";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { parseStatus } from "./publication-status.dto";
@Injectable()
export class PublicationStatusService {
  constructor(
    @Inject(CatalogRepository) readonly repo: CatalogRepository,
    @Inject(CatalogChapterAccess) readonly works: CatalogChapterAccess,
    @Inject(OwnedWorkMapper) readonly mapper: OwnedWorkMapper,
    @Inject(AUTHOR_WRITE_ACCESS) readonly writes: AuthorWriteAccess,
    @Inject(CLOCK) readonly clock: Clock,
    @Optional()
    @Inject(CatalogCacheService)
    private readonly cache?: CatalogCacheService,
  ) {}
  async changeStatus(p: Principal, id: string, body: unknown) {
    const input = parseStatus(body);
    const row = await this.repo.db.transaction(async (tx) => {
      await this.writes.assertAllowed(tx, p);
      const w = await this.works.lockOwned(tx, p.userId, id);
      if (w.version !== input.expectedVersion)
        throw new ApiFailure(
          409,
          "VERSION_409",
          "This story has changed. Reload before trying again.",
        );
      if (!w.publishedChapterCount)
        throw new ApiFailure(
          409,
          "WORK_409",
          "Draft until the first chapter is published.",
        );
      if (w.status !== input.status) {
        if (input.status === "completed") {
          const active = await tx.$queryRaw<
            { id: string }[]
          >`SELECT c.id FROM chapters c JOIN chapter_schedules s ON s.chapter_id=c.id WHERE c.work_id=${id}::uuid AND c.published_revision_id IS NULL AND s.state IN ('queued','blocked','retry') LIMIT 1`;
          if (active.length)
            throw new ApiFailure(
              409,
              "SCHEDULE_409",
              "Cancel scheduled publication of unpublished chapters before marking this story Completed.",
            );
        }
        await tx.work.update({
          where: { id },
          data: {
            status: input.status,
            version: { increment: 1 },
            updatedAt: this.clock.now(),
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: p.userId,
            action: "work.status_changed",
            resourceType: "work",
            resourceId: id,
            metadata: { status: input.status },
          },
        });
      }
      return tx.work.findUniqueOrThrow({
        where: { id },
        include: ownedInclude,
      });
    });
    await this.cache?.bumpCatalogVersion();
    return this.mapper.map(row, p);
  }
}
