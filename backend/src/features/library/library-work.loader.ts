import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { DbTx } from "../../core/database/database.service";
import {
  MEDIA_URL_ACCESS,
  type MediaUrlAccess,
} from "../../shared/contracts/media";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { publicEligibility } from "../../shared/policies/public-work";

@Injectable()
export class LibraryWorkLoader {
  constructor(@Inject(MEDIA_URL_ACCESS) private readonly media: MediaUrlAccess) {}

  async loadPublicWorks(tx: DbTx, workIds: string[]): Promise<Map<string, any>> {
    const out = new Map<string, any>();
    if (!workIds.length) return out;
    const rows = await tx.work.findMany({
      where: { id: { in: workIds } },
      select: {
        id: true,
        slug: true,
        title: true,
        synopsis: true,
        medium: true,
        type: true,
        releaseYear: true,
        status: true,
        effectiveContentRating: true,
        publishedChapterCount: true,
        firstPublishedAt: true,
        createdAt: true,
        coverId: true,
        ownerId: true,
        owner: {
          select: {
            id: true,
            username: true,
            displayName: true,
            penName: true,
            bio: true,
          },
        },
        taxonomies: {
          select: {
            taxonomy: {
              select: {
                id: true,
                kind: true,
                slug: true,
                name: true,
                minimumContentRating: true,
              },
            },
          },
        },
      },
    });
    const metrics = await tx.$queryRaw<any[]>(
      Prisma.sql`SELECT w.id, COALESCE(m.view_count,0) AS views, COALESCE(m.bookmark_count,0) AS bookmarks, CASE WHEN COALESCE(m.rating_dirty_generation,0)>COALESCE(m.rating_published_generation,0) THEN COALESCE((SELECT count(*) FROM user_work_states uws WHERE uws.work_id=w.id AND uws.bookmarked AND uws.rating_tenths IS NOT NULL),0) ELSE COALESCE(m.rating_count,0) END AS votes, CASE WHEN COALESCE(m.rating_dirty_generation,0)>COALESCE(m.rating_published_generation,0) THEN (SELECT ROUND(SUM(uws.rating_tenths)::numeric/NULLIF(COUNT(*)::numeric*10,0),2) FROM user_work_states uws WHERE uws.work_id=w.id AND uws.bookmarked AND uws.rating_tenths IS NOT NULL) ELSE ROUND(m.rating_sum_tenths::numeric/NULLIF(m.rating_count::numeric*10,0),2) END AS rating, (SELECT max(c.published_at) FROM chapters c WHERE c.work_id=w.id AND c.published_revision_id IS NOT NULL) AS updated FROM works w LEFT JOIN public_work_metrics m ON m.work_id=w.id WHERE w.id IN (${Prisma.join(workIds.map((id) => Prisma.sql`${id}::uuid`))})`,
    );
    const owners = [...new Set(rows.map((r) => r.ownerId))];
    const ownerStats = owners.length
      ? await tx.$queryRaw<any[]>(
          Prisma.sql`SELECT w.owner_id, count(*) AS works, sum(w.published_chapter_count) AS chapters FROM works w WHERE ${publicEligibility("w")} AND w.owner_id IN (${Prisma.join(owners.map((id) => Prisma.sql`${id}::uuid`))}) GROUP BY w.owner_id`,
        )
      : [];

    for (const r of rows) {
      let coverUrl: string | null = null;
      try {
        coverUrl = (await this.media.access(null, r.coverId)).url;
      } catch (error) {
        if (
          !(
            error instanceof ApiFailure &&
            ["MEDIA_404", "MEDIA_503"].includes(error.code)
          )
        ) {
          throw error;
        }
      }
      const m = metrics.find((x) => x.id === r.id);
      const st = ownerStats.find((x) => x.owner_id === r.ownerId);
      const statistics = {
        publishedWorks: Number(st?.works ?? 0),
        publishedChapters: Number(st?.chapters ?? 0),
      };
      const taxonomy = (kind: string) =>
        r.taxonomies
          .filter((t) => t.taxonomy.kind === kind)
          .map(({ taxonomy: t }) => ({ ...t }));
      out.set(r.id, {
        id: r.id,
        slug: r.slug,
        title: r.title,
        synopsis: r.synopsis,
        medium: r.medium,
        type: r.type,
        releaseYear: r.releaseYear,
        status: r.status,
        contentRating: r.effectiveContentRating,
        publishedChapterCount: r.publishedChapterCount,
        firstPublishedAt: r.firstPublishedAt?.toISOString() || null,
        createdAt: r.createdAt.toISOString(),
        updatedAt: m?.updated ? new Date(m.updated).toISOString() : null,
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
        rating: m?.rating == null ? null : Number(m.rating),
        ratingCount: Number(m?.votes ?? 0),
        bookmarkCount: Number(m?.bookmarks ?? 0),
        viewCount: Number(m?.views ?? 0),
      });
    }
    return out;
  }
}
