import { Inject, Injectable, Optional } from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import { CatalogCacheService } from "./catalog-cache.service";
import { CatalogRepository, ownedInclude } from "./catalog.repository";
import { OwnedWorkMapper } from "./owned-work.mapper";
import { normalizeCreate } from "./create-novel.dto";
import { deriveContentRating } from "./content-rating";
import {
  AUTHOR_READ_ACCESS,
  type AuthorReadAccess,
  AUTHOR_WRITE_ACCESS,
  type AuthorWriteAccess,
} from "../../shared/contracts/author-access";
import { MEDIA_ACCESS, type MediaAccess } from "../../shared/contracts/media";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import type { Principal } from "../../shared/contracts/auth";
import type {
  CreateNovelResult,
  ContentRating,
} from "../../shared/contracts/catalog";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { isUUID } from "../../shared/validation/uuid";
@Injectable()
export class CatalogService {
  constructor(
    @Inject(CatalogRepository) private readonly repo: CatalogRepository,
    @Inject(OwnedWorkMapper) private readonly mapper: OwnedWorkMapper,
    @Inject(AUTHOR_WRITE_ACCESS) private readonly writes: AuthorWriteAccess,
    @Inject(AUTHOR_READ_ACCESS) private readonly reads: AuthorReadAccess,
    @Inject(MEDIA_ACCESS) private readonly media: MediaAccess,
    @Inject(CLOCK) private readonly clock: Clock,
    @Optional()
    @Inject(CatalogCacheService)
    private readonly cache?: CatalogCacheService,
  ) {}
  async createNovel(
    p: Principal,
    body: unknown,
    key: string,
  ): Promise<CreateNovelResult> {
    const input = normalizeCreate(body);
    if (!isUUID(key))
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "A valid Idempotency-Key is required.",
      );
    key = key.toLowerCase();
    const hash = createHash("sha256")
      .update(JSON.stringify(input))
      .digest("hex");
    const result = await this.repo.db.transaction(async (tx) => {
      await this.writes.assertAllowed(tx, p);
      const now = this.clock.now();
      if (
        await tx.workCommandTombstone.findUnique({
          where: {
            actorId_operation_key: {
              actorId: p.userId,
              operation: "POST /works",
              key,
            },
          },
        })
      )
        throw new ApiFailure(
          409,
          "IDEMPOTENCY_409",
          "This story was deleted. Start a new create request explicitly.",
        );
      const prior = await tx.createReceipt.findUnique({
        where: {
          actorId_operation_key: {
            actorId: p.userId,
            operation: "POST /works",
            key,
          },
        },
        include: { work: true },
      });
      if (prior) {
        if (
          prior.payloadHash !== hash ||
          prior.retryUntil <= now ||
          prior.work.deletedAt
        )
          throw new ApiFailure(
            409,
            "IDEMPOTENCY_409",
            "This create request cannot be reused. Check My stories before starting a new request.",
          );
        return {
          id: prior.workId,
          warnings: prior.warnings as "DUPLICATE_TITLE"[],
        };
      }
      if (
        (await tx.work.count({
          where: { ownerId: p.userId, status: "draft", deletedAt: null },
        })) >= 50
      )
        throw new ApiFailure(
          409,
          "QUOTA_409",
          "You can have up to 50 draft stories.",
        );
      const taxonomy = await tx.taxonomy.findMany({
        where: { id: { in: [...input.genreIds, ...input.warningIds] } },
      });
      const fields = [];
      if (
        input.genreIds.some(
          (id) => !taxonomy.some((t) => t.id === id && t.kind === "genre"),
        )
      )
        fields.push({
          path: "genreIds",
          message: "Choose at least one valid genre.",
        });
      if (
        input.warningIds.some(
          (id) => !taxonomy.some((t) => t.id === id && t.kind === "warning"),
        )
      )
        fields.push({
          path: "warningIds",
          message: "Choose valid content warnings.",
        });
      if (fields.length)
        throw new ApiFailure(
          400,
          "VALIDATION_400",
          "Please check the story details.",
          { fields },
        );
      await this.media.lockReadyCover(tx, p.userId, input.coverId);
      const titleKey = input.title.toLowerCase(),
        warnings: "DUPLICATE_TITLE"[] = (await tx.work.count({
          where: { ownerId: p.userId, titleKey, deletedAt: null },
        }))
          ? ["DUPLICATE_TITLE"]
          : [];
      const id = randomUUID(),
        base =
          input.title
            .toLowerCase()
            .normalize("NFKD")
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "")
            .slice(0, 100) || "novel";
      const rating = deriveContentRating(
        input.declaredContentRating,
        taxonomy
          .filter((t) => t.kind === "warning")
          .map((t) => t.minimumContentRating as ContentRating),
        null,
      );
      await tx.work.create({
        data: {
          id,
          ownerId: p.userId,
          coverId: input.coverId,
          slug: base + "-" + id,
          title: input.title,
          titleKey,
          synopsis: input.synopsis,
          medium: input.medium,
          type: input.type || "novel",
          language: input.language ?? "English",
          declaredContentRating: input.declaredContentRating,
          effectiveContentRating: rating,
          createdAt: now,
          updatedAt: now,
          taxonomies: { create: taxonomy.map((t) => ({ taxonomyId: t.id })) },
        },
      });
      await this.media.attachCover(tx, id, input.coverId);
      await tx.createReceipt.create({
        data: {
          actorId: p.userId,
          operation: "POST /works",
          key,
          payloadHash: hash,
          workId: id,
          warnings,
          createdAt: now,
          retryUntil: new Date(now.getTime() + 86400000),
          retainUntil: new Date(now.getTime() + 2592000000),
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: p.userId,
          action: "work.created",
          resourceType: "work",
          resourceId: id,
          metadata: { coverId: input.coverId },
        },
      });
      return { id, warnings };
    });
    const row = await this.repo.db.client.work.findUniqueOrThrow({
      where: { id: result.id },
      include: ownedInclude,
    });
    return { work: await this.mapper.map(row, p), warnings: result.warnings };
  }
  async listOwned(
    p: Principal,
    q: import("./owned-works.dto").OwnedWorksQuery,
  ) {
    await this.reads.assertAllowed(p);
    const result = await this.repo.listOwned(p.userId, q);
    return {
      items: await Promise.all(
        result.rows.map((row) => this.mapper.map(row, p)),
      ),
      total: result.total,
    };
  }
  async getOwned(p: Principal, id: string) {
    await this.reads.assertAllowed(p);
    const row = await this.repo.db.client.work.findFirst({
      where: { id, ownerId: p.userId, deletedAt: null, medium: 'novel' },
      include: ownedInclude,
    });
    if (!row) throw new ApiFailure(404, "WORK_404", "Story not found.");
    return this.mapper.map(row, p);
  }
  async taxonomies(q: { page: number; limit: number; kind?: string }) {
    const load = async () => {
      const where = q.kind ? { kind: q.kind } : {};
      const [items, total] = await Promise.all([
        this.repo.db.client.taxonomy.findMany({
          where,
          orderBy: [{ kind: "asc" }, { name: "asc" }, { id: "asc" }],
          skip: (q.page - 1) * q.limit,
          take: q.limit,
        }),
        this.repo.db.client.taxonomy.count({ where }),
      ]);
      return {
        items: items.map((t) => ({
          id: t.id,
          kind: t.kind,
          slug: t.slug,
          name: t.name,
          minimumContentRating: t.minimumContentRating,
        })),
        total,
      };
    };
    if (!this.cache) return load();
    return this.cache.wrapTaxonomies(
      `${q.kind ?? "all"}:${q.page}:${q.limit}`,
      load,
    );
  }
}
