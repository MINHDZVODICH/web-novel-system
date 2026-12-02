import { WorkActionPolicy, parseAdminAction } from "./work-action-policy";
import { Inject, Injectable, Optional } from "@nestjs/common";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { CatalogCacheService } from "./catalog-cache.service";
import { CatalogRepository } from "./catalog.repository";
import {
  AUTHOR_WRITE_ACCESS,
  type AuthorWriteAccess,
} from "../../shared/contracts/author-access";
import {
  WORK_DELETION_MEDIA,
  type WorkDeletionMedia,
} from "../../shared/contracts/work-deletion";
import type { Principal } from "../../shared/contracts/auth";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { isUUID } from "../../shared/validation/uuid";
import { parseDeletion, type DeletionItem } from "./work-deletion.dto";
@Injectable()
export class WorkDeletionService {
  constructor(
    @Inject(CatalogRepository) readonly repo: CatalogRepository,
    @Inject(AUTHOR_WRITE_ACCESS) readonly writes: AuthorWriteAccess,
    @Inject(WORK_DELETION_MEDIA) readonly media: WorkDeletionMedia,
    @Inject(WorkActionPolicy) readonly policy: WorkActionPolicy,
    @Inject(CLOCK) readonly clock: Clock,
    @Optional()
    @Inject(CatalogCacheService)
    private readonly cache?: CatalogCacheService,
  ) {}
  deleteOne(p: Principal, id: string, body: unknown, key: string) {
    return this.run(p, parseDeletion(body, id), key, "DELETE /works/" + id);
  }
  deleteSelected(p: Principal, body: unknown, key: string) {
    return this.run(p, parseDeletion(body), key, "POST /works/deletions");
  }
  deleteAsAdmin(p: Principal, id: string, body: unknown, key: string) {
    const { input, reason } = parseAdminAction("delete", body);
    return this.run(
      p,
      parseDeletion(input, id),
      key,
      "ADMIN DELETE /works/" + id,
      true,
      reason,
    );
  }
  private async run(
    p: Principal,
    items: DeletionItem[],
    key: string,
    operation: string,
    admin = false,
    reason?: string,
  ) {
    if (!isUUID(key || ""))
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "A valid Idempotency-Key is required.",
      );
    key = key.toLowerCase();
    const hash = createHash("sha256")
      .update(JSON.stringify(admin ? { items, reason } : items))
      .digest("hex");
    const result = await this.repo.db.transaction(async (tx) => {
      await this.policy.assertActor(tx, p, admin);
      const now = this.clock.now(),
        receiptKey = {
          actorId_operation_key: { actorId: p.userId, operation, key },
        };
      const prior = await tx.workDeletionReceipt.findUnique({
        where: receiptKey,
      });
      if (prior) {
        if (prior.payloadHash !== hash || prior.retryUntil <= now)
          throw new ApiFailure(
            409,
            "IDEMPOTENCY_409",
            "This delete command cannot be reused. Check My stories.",
          );
        return { deletedIds: prior.deletedIds as string[] };
      }
      const ids = items.map((i) => i.workId);
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM works WHERE id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`,
      );
      const works = await tx.work.findMany({ where: { id: { in: ids } } });
      for (const i of items) {
        const w = works.find((w) => w.id === i.workId);
        if (
          !w ||
          w.deletedAt ||
          (!admin && (w.ownerId !== p.userId || w.locked))
        )
          throw new ApiFailure(404, "WORK_404", "Story not found.");
        if (w.version !== i.expectedVersion || w.title !== i.confirmationTitle)
          throw new ApiFailure(
            409,
            "VERSION_409",
            "This story has changed. Reload before deleting.",
          );
      }
      const chapters = await tx.$queryRaw<{ id: string }[]>(
          Prisma.sql`SELECT id FROM chapters WHERE work_id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`,
        ),
        chapterIds = chapters.map((c) => c.id);
      await tx.$queryRaw(
        Prisma.sql`SELECT s.id FROM chapter_schedules s JOIN chapters c ON c.id=s.chapter_id WHERE c.work_id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY s.id FOR UPDATE OF s`,
      );
      const retired = await this.media.retire(tx, ids);
      for (const r of await tx.createReceipt.findMany({
        where: { workId: { in: ids } },
      }))
        await tx.workCommandTombstone.upsert({
          where: {
            actorId_operation_key: {
              actorId: r.actorId,
              operation: r.operation,
              key: r.key,
            },
          },
          create: {
            actorId: r.actorId,
            operation: r.operation,
            key: r.key,
            retainUntil: new Date(now.getTime() + 2592000000),
          },
          update: {},
        });
      await tx.chapterSchedule.deleteMany({
        where: { chapterId: { in: chapterIds } },
      });
      const imports = await tx.chapterImport.findMany({
        where: { workId: { in: ids } },
        select: { id: true },
      });
      await tx.importAssetReference.deleteMany({
        where: { importId: { in: imports.map((i) => i.id) } },
      });
      await tx.chapterImport.deleteMany({ where: { workId: { in: ids } } });
      await tx.chapterTitleClaim.deleteMany({ where: { workId: { in: ids } } });
      await tx.chapterRevision.deleteMany({
        where: { chapterId: { in: chapterIds } },
      });
      await tx.chapter.deleteMany({ where: { workId: { in: ids } } });
      await tx.chapterCommandReceipt.deleteMany({
        where: { workId: { in: ids } },
      });
      await tx.createReceipt.deleteMany({ where: { workId: { in: ids } } });
      await tx.workTaxonomy.deleteMany({ where: { workId: { in: ids } } });
      await tx.mediaReference.deleteMany({ where: { workId: { in: ids } } });
      await this.media.purge(tx, retired.pageIds);
      await tx.work.deleteMany({ where: { id: { in: ids } } });
      await this.media.purge(tx, retired.coverIds);
      await tx.auditLog.deleteMany({
        where: {
          OR: [
            { resourceType: "work", resourceId: { in: ids } },
            { resourceType: "chapter", resourceId: { in: chapterIds } },
          ],
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: p.userId,
          action: "work.deleted",
          resourceType: "work_deletion",
          resourceId: key,
          metadata: {
            deletedIds: ids,
            ...(admin ? { admin: true, reason } : {}),
          },
        },
      });
      await tx.workDeletionReceipt.create({
        data: {
          actorId: p.userId,
          operation,
          key,
          payloadHash: hash,
          deletedIds: ids,
          createdAt: now,
          retryUntil: new Date(now.getTime() + 86400000),
          retainUntil: new Date(now.getTime() + 2592000000),
        },
      });
      return { deletedIds: ids };
    });
    await this.cache?.bumpCatalogVersion();
    return result;
  }
}
