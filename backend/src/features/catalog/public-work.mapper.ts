import { Inject, Injectable } from "@nestjs/common";
import {
  MEDIA_URL_ACCESS,
  type MediaUrlAccess,
} from "../../shared/contracts/media";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import type { PublicWorkSource } from "./discovery.repository";
export function publicNumber(value: unknown) {
  const n = Number(value ?? 0);
  if (!Number.isSafeInteger(n) || n < 0)
    throw new ApiFailure(
      503,
      "METRIC_503",
      "Public metrics are temporarily unavailable.",
    );
  return n;
}
@Injectable()
export class PublicWorkMapper {
  constructor(@Inject(MEDIA_URL_ACCESS) private media: MediaUrlAccess) {}
  refreshStatistics<
    T extends {
      owner: {
        id: string;
        statistics: { publishedWorks: number; publishedChapters: number };
      };
      authors: {
        userId: string;
        publishedWorks: number;
        publishedChapters: number;
      }[];
    },
  >(work: T, stats: any[]): T {
    const row = stats.find((s) => s.owner_id === work.owner.id);
    const statistics = {
      publishedWorks: publicNumber(row?.works),
      publishedChapters: publicNumber(row?.chapters),
    };
    return {
      ...work,
      owner: { ...work.owner, statistics },
      authors: work.authors.map((a) => ({ ...a, ...statistics })),
    };
  }
  async mapMany(rows: PublicWorkSource[]) {
    return Promise.all(
      rows.map(async (r) => {
        let coverUrl: string | null = null;
        try {
          coverUrl = (await this.media.access(null, r.coverId)).url;
        } catch (error) {
          if (!(
            error instanceof ApiFailure &&
            ["MEDIA_404", "MEDIA_503"].includes(error.code)
          ))
            throw error;
        }
        const taxonomy = (kind: string) =>
          r.taxonomies
            .filter((t) => t.taxonomy.kind === kind)
            .map(({ taxonomy: t }) => ({ ...t }));
        const statistics = {
          publishedWorks: publicNumber(r.statistics?.works),
          publishedChapters: publicNumber(r.statistics?.chapters),
        };
        return {
          id: r.id,
          slug: r.slug,
          title: r.title,
          synopsis: r.synopsis,
          medium: r.medium,
          type: r.type,
          language: r.language,
          releaseYear: r.releaseYear,
          status: r.status,
          contentRating: r.effectiveContentRating,
          publishedChapterCount: r.publishedChapterCount,
          firstPublishedAt: r.firstPublishedAt?.toISOString() || null,
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.metrics.updated?.toISOString() || null,
          coverUrl,
          genres: taxonomy("genre"),
          tags: taxonomy("tag"),
          warnings: taxonomy("warning"),
          owner: { ...r.owner, avatarUrl: null, bannerUrl: null, statistics },
          authors: [
            {
              id: r.owner.id,
              slug: r.owner.username,
              name: r.owner.penName || r.owner.displayName,
              bio: r.owner.bio,
              userId: r.owner.id,
              canFollow: false,
              ...statistics,
            },
          ],
          rating: r.metrics.rating === null ? null : Number(r.metrics.rating),
          ratingCount: publicNumber(r.metrics.votes),
          bookmarkCount: publicNumber(r.metrics.bookmarks),
          viewCount: publicNumber(r.metrics.views),
        };
      }),
    );
  }
}
