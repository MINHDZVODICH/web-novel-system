import { Inject, Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { CatalogRepository, ownedInclude } from "./catalog.repository";
import {
  IDENTITY_READER,
  type IdentityReader,
} from "../../shared/contracts/auth";
import {
  MEDIA_URL_ACCESS,
  type MediaUrlAccess,
} from "../../shared/contracts/media";
import type { OwnedWork, ContentRating } from "../../shared/contracts/catalog";
import type { Principal } from "../../shared/contracts/auth";
type Row = Prisma.WorkGetPayload<{ include: typeof ownedInclude }>;
@Injectable()
export class OwnedWorkMapper {
  constructor(
    @Inject(CatalogRepository) private readonly repo: CatalogRepository,
    @Inject(IDENTITY_READER) private readonly users: IdentityReader,
    @Inject(MEDIA_URL_ACCESS) private readonly media: MediaUrlAccess,
  ) {}
  async map(row: Row, p: Principal | null): Promise<OwnedWork> {
    const owner = row.owner;
    const caps = await this.users.getAuthUser(owner.id);
    let coverUrl: string | null = null;
    try {
      coverUrl = (await this.media.access(p, row.coverId)).url;
    } catch {
      /* Asset identity remains valid when signing is unavailable. */
    }
    const taxonomy = (kind: string) =>
      row.taxonomies
        .filter((t) => t.taxonomy.kind === kind)
        .map(({ taxonomy: t }) => ({
          id: t.id,
          kind: t.kind as "genre" | "tag" | "warning",
          slug: t.slug,
          name: t.name,
          minimumContentRating: t.minimumContentRating as ContentRating,
        }));
    const stats = await this.repo.db.client.work.aggregate({
      where: {
        ownerId: owner.id,
        deletedAt: null,
        publishedChapterCount: { gt: 0 },
      },
      _count: true,
      _sum: { publishedChapterCount: true },
    });
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      synopsis: row.synopsis,
      medium: row.medium as "novel" | "comic",
      type: row.type,
      language: row.language as OwnedWork["language"],
      releaseYear: row.releaseYear,
      owner: {
        id: owner.id,
        username: owner.username,
        displayName: owner.displayName,
        penName: owner.penName,
        bio: owner.bio,
        avatarUrl: null,
        bannerUrl: null,
        canAuthor: caps.canAuthor,
        statistics: {
          publishedWorks: stats._count,
          publishedChapters: stats._sum.publishedChapterCount || 0,
        },
      },
      authors: [
        {
          id: owner.id,
          slug: owner.username,
          name: owner.penName || owner.displayName,
          bio: owner.bio,
          userId: owner.id,
          canFollow: false,
          publishedWorks: stats._count,
          publishedChapters: stats._sum.publishedChapterCount || 0,
        },
      ],
      coverUrl,
      coverId: row.coverId,
      genres: taxonomy("genre"),
      warnings: taxonomy("warning"),
      tags: [],
      status: row.status as OwnedWork["status"],
      visibility: row.visibility as OwnedWork["visibility"],
      publishedChapterCount: row.publishedChapterCount,
      rating: null,
      bookmarkCount: 0,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      locked: row.locked,
      creationComplete: row.creationComplete,
      version: row.version,
      contentRating: row.effectiveContentRating as ContentRating,
      declaredContentRating: row.declaredContentRating as ContentRating,
      firstPublishedAt: row.firstPublishedAt?.toISOString() || null,
      canEditWork: caps.canEditWork && !row.locked,
    };
  }
}
