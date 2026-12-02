import { Inject, Injectable } from "@nestjs/common";
import { CatalogRepository, ownedInclude } from "./catalog.repository";
import { CatalogChapterAccess } from "./catalog-chapter-access";
import { OwnedWorkMapper } from "./owned-work.mapper";
import {
  AUTHOR_WRITE_ACCESS,
  type AuthorWriteAccess,
} from "../../shared/contracts/author-access";
import { MEDIA_ACCESS, type MediaAccess } from "../../shared/contracts/media";
import type { Principal } from "../../shared/contracts/auth";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import type { ContentRating } from "../../shared/contracts/catalog";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { parseWorkDetailsPatch } from "./work-details.dto";
import { deriveContentRating } from "./content-rating";
@Injectable()
export class WorkDetailsService {
  constructor(
    @Inject(CatalogRepository) readonly repo: CatalogRepository,
    @Inject(CatalogChapterAccess) readonly works: CatalogChapterAccess,
    @Inject(OwnedWorkMapper) readonly mapper: OwnedWorkMapper,
    @Inject(AUTHOR_WRITE_ACCESS) readonly writes: AuthorWriteAccess,
    @Inject(MEDIA_ACCESS) readonly media: MediaAccess,
    @Inject(CLOCK) readonly clock: Clock,
  ) {}
  async update(p: Principal, id: string, body: unknown) {
    const input = parseWorkDetailsPatch(body);
    const row = await this.repo.db.transaction(async (tx) => {
      await this.writes.assertAllowed(tx, p);
      const w = await this.works.lockOwned(tx, p.userId, id);
      if (w.version !== input.expectedVersion)
        throw new ApiFailure(
          409,
          "VERSION_409",
          "This story has changed. Reload before saving again.",
        );
      const current = await tx.work.findUniqueOrThrow({
        where: { id },
        include: ownedInclude,
      });
      const oldIds = (kind: string) =>
        current.taxonomies
          .filter((t) => t.taxonomy.kind === kind)
          .map((t) => t.taxonomyId)
          .sort();
      const genreIds = input.genreIds ?? oldIds("genre"),
        warningIds = input.warningIds ?? oldIds("warning"),
        title = input.title ?? w.title,
        synopsis = input.synopsis ?? w.synopsis,
        language = input.language ?? w.language,
        coverId = input.coverId ?? w.coverId,
        declared =
          input.declaredContentRating ??
          (w.declaredContentRating as ContentRating);
      const taxonomy = await tx.taxonomy.findMany({
        where: { id: { in: [...genreIds, ...warningIds] } },
      });
      if (
        title.length < 3 ||
        title.length > 100 ||
        synopsis.length < 30 ||
        synopsis.length > 500 ||
        !genreIds.length ||
        genreIds.some(
          (id) => !taxonomy.some((t) => t.id === id && t.kind === "genre"),
        ) ||
        warningIds.some(
          (id) => !taxonomy.some((t) => t.id === id && t.kind === "warning"),
        )
      )
        throw new ApiFailure(
          400,
          "VALIDATION_400",
          "Use a valid title, synopsis and at least one valid genre.",
        );
      const rating = deriveContentRating(
        declared,
        taxonomy
          .filter((t) => t.kind === "warning")
          .map((t) => t.minimumContentRating as ContentRating),
        w.adminContentRatingFloor as ContentRating | null,
      );
      const same =
        title === w.title &&
        synopsis === w.synopsis &&
        language === w.language &&
        coverId === w.coverId &&
        declared === w.declaredContentRating &&
        rating === w.effectiveContentRating &&
        JSON.stringify(genreIds) === JSON.stringify(oldIds("genre")) &&
        JSON.stringify(warningIds) === JSON.stringify(oldIds("warning"));
      if (same) {
        await this.media.lockReadyCover(tx, p.userId, coverId);
        return current;
      }
      await this.media.replaceCover(tx, id, p.userId, w.coverId, coverId);
      for (const [kind, values] of [
        ["genre", input.genreIds],
        ["warning", input.warningIds],
      ] as const) {
        if (values !== undefined) {
          await tx.workTaxonomy.deleteMany({
            where: { workId: id, taxonomy: { kind } },
          });
          await tx.workTaxonomy.createMany({
            data: values.map((taxonomyId) => ({ workId: id, taxonomyId })),
            skipDuplicates: true,
          });
        }
      }
      await tx.work.update({
        where: { id },
        data: {
          title,
          titleKey: title.toLowerCase(),
          synopsis,
          language,
          coverId,
          declaredContentRating: declared,
          effectiveContentRating: rating,
          updatedAt: this.clock.now(),
          version: { increment: 1 },
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: p.userId,
          action: "work.details_updated",
          resourceType: "work",
          resourceId: id,
          metadata: {},
        },
      });
      return tx.work.findUniqueOrThrow({
        where: { id },
        include: ownedInclude,
      });
    });
    return this.mapper.map(row, p);
  }
}
