import { WorkActionPolicy, parseAdminAction } from "./work-action-policy";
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
import { parseVisibility } from "./work-visibility.dto";
@Injectable()
export class WorkVisibilityService {
  constructor(
    @Inject(CatalogRepository) readonly repo: CatalogRepository,
    @Inject(CatalogChapterAccess) readonly works: CatalogChapterAccess,
    @Inject(OwnedWorkMapper) readonly mapper: OwnedWorkMapper,
    @Inject(AUTHOR_WRITE_ACCESS) readonly writes: AuthorWriteAccess,
    @Inject(WorkActionPolicy) readonly policy: WorkActionPolicy,
    @Inject(CLOCK) readonly clock: Clock,
    @Optional()
    @Inject(CatalogCacheService)
    private readonly cache?: CatalogCacheService,
  ) {}
  async change(p: Principal, id: string, body: unknown) {
    return this.execute(p, id, body, false);
  }
  async changeAsAdmin(p: Principal, id: string, body: unknown) {
    const { input, reason } = parseAdminAction("hide", body);
    return this.execute(p, id, input, true, reason);
  }
  private async execute(
    p: Principal,
    id: string,
    body: unknown,
    admin: boolean,
    reason?: string,
  ) {
    const input = parseVisibility(body);
    const row = await this.repo.db.transaction(async (tx) => {
      const w = await this.policy.lock(tx, p, id, admin);
      if (w.version !== input.expectedVersion)
        throw new ApiFailure(
          409,
          "VERSION_409",
          "This story has changed. Reload before trying again.",
        );
      if (w.status === "draft" || !w.publishedChapterCount)
        throw new ApiFailure(
          409,
          "WORK_409",
          "Draft until the first chapter is published.",
        );
      if (w.visibility !== input.visibility) {
        await tx.work.update({
          where: { id },
          data: {
            visibility: input.visibility,
            updatedAt: this.clock.now(),
            version: { increment: 1 },
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: p.userId,
            action: "work.visibility_changed",
            resourceType: "work",
            resourceId: id,
            metadata: {
              visibility: input.visibility,
              ...(admin ? { admin: true, reason } : {}),
            },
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
