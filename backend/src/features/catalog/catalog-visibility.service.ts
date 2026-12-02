import { CHAPTER_MEDIA_VISIBILITY } from "../../shared/contracts/chapters";
import { Inject, Injectable, Optional } from "@nestjs/common";
import { CatalogRepository, publicPredicate } from "./catalog.repository";
import type { Principal } from "../../shared/contracts/auth";
import type { MediaVisibility } from "../../shared/contracts/media";
@Injectable()
export class CatalogVisibilityService implements MediaVisibility {
  constructor(
    @Inject(CatalogRepository) private readonly repo: CatalogRepository,
    @Optional()
    @Inject(CHAPTER_MEDIA_VISIBILITY)
    readonly pages?: MediaVisibility,
  ) {}
  async canReadAsset(principal: Principal | null, assetId: string) {
    const a = await this.repo.db.client.mediaAsset.findUnique({
      where: { id: assetId },
    });
    if (a?.purpose === "chapter_page")
      return (await this.pages?.canReadAsset(principal, assetId)) ?? false;
    return (
      (await this.repo.db.client.work.count({
        where: {
          ...publicPredicate,
          coverId: assetId,
          mediaReferences: { some: { assetId } },
        },
      })) > 0
    );
  }
}
