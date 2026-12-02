import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { DbTx } from "../../core/database/database.service";
import { publicEligibility } from "./public-work-policy";
import type { DiscoveryQuery } from "./discovery.dto";
export const publicSelect = {
  id: true,
  slug: true,
  title: true,
  synopsis: true,
  medium: true,
  type: true,
  language: true,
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
} as const;
export type PublicWorkSource = Prisma.WorkGetPayload<{
  select: typeof publicSelect;
}> & { metrics: any; statistics: any };
@Injectable()
export class DiscoveryRepository {
  async search(tx: DbTx, q: DiscoveryQuery, cutoff: Date) {
    const pattern = "%" + q.q.replace(/[\\%_]/g, "\\$&") + "%";
    const author = q.authorUsername ? Prisma.sql`AND (
      EXISTS (SELECT 1 FROM users u WHERE u.id = w.owner_id AND u.username_key = ${q.authorUsername})
      OR EXISTS (
        SELECT 1 FROM work_authors wa
        JOIN authors a ON a.id = wa.author_id
        JOIN users u ON u.id = a.user_id
        WHERE wa.work_id = w.id AND wa.role = 'author' AND u.username_key = ${q.authorUsername}
      )
    )` : Prisma.empty;
    const creditedAuthor = q.authorSlug ? Prisma.sql`AND EXISTS (
      SELECT 1 FROM work_authors wa
      JOIN authors a ON a.id = wa.author_id
      WHERE wa.work_id = w.id AND wa.role = 'author' AND lower(a.slug) = ${q.authorSlug}
    )` : Prisma.empty;
    const tax = (ids: string[], kind: string) =>
      ids.map(
        (id) =>
          Prisma.sql`AND EXISTS(SELECT 1 FROM work_taxonomies wt JOIN taxonomies t ON t.id=wt.taxonomy_id WHERE wt.work_id=w.id AND t.id=${id}::uuid AND t.kind=${kind})`,
      );
    const filter = Prisma.sql`${publicEligibility("w", q.contentMode)} AND w.title ILIKE ${pattern} ${author} ${creditedAuthor} ${q.medium ? Prisma.sql`AND w.medium=${q.medium}` : Prisma.empty} ${q.type.length ? Prisma.sql`AND w.type IN (${Prisma.join(q.type)})` : Prisma.empty} ${q.status.length ? Prisma.sql`AND w.status IN (${Prisma.join(q.status)})` : Prisma.empty} ${q.language.length ? Prisma.sql`AND w.language IN (${Prisma.join(q.language)})` : Prisma.empty} ${q.year !== undefined ? Prisma.sql`AND w.release_year=${q.year}` : Prisma.empty} ${q.minChapters !== undefined ? Prisma.sql`AND w.published_chapter_count>=${q.minChapters}` : Prisma.empty} ${q.genreId.length || q.tagId.length ? Prisma.join([...tax(q.genreId, "genre"), ...tax(q.tagId, "tag")], " ") : Prisma.empty} ${q.sort === "bingeable" ? Prisma.sql`AND w.status='completed'` : Prisma.empty}`;
    const ranking: Record<DiscoveryQuery["sort"], Prisma.Sql> = {
      popularity: Prisma.sql`COALESCE(m.view_count,0) DESC`,
      most_bookmarked: Prisma.sql`COALESCE(m.bookmark_count,0) DESC`,
      top_rated: Prisma.sql`CASE WHEN COALESCE(m.rating_dirty_generation,0)>COALESCE(m.rating_published_generation,0) THEN (SELECT ROUND(SUM(uws.rating_tenths)::numeric/NULLIF(COUNT(*)::numeric*10,0),2) FROM user_work_states uws WHERE uws.work_id=w.id AND uws.bookmarked AND uws.rating_tenths IS NOT NULL) ELSE ROUND(m.rating_sum_tenths::numeric/NULLIF(m.rating_count*10,0),2) END DESC NULLS LAST`,
      trending: Prisma.sql`COALESCE((SELECT SUM(b.views) FROM public_work_view_minute_buckets b WHERE b.work_id=w.id AND b.bucket_at>=${new Date(cutoff.getTime() - 7 * 86400000)} AND b.bucket_at<${cutoff}),0) DESC`,
      updated: Prisma.sql`(SELECT max(c.published_at) FROM chapters c WHERE c.work_id=w.id AND c.published_revision_id IS NOT NULL) DESC NULLS LAST`,
      added: Prisma.sql`w.first_published_at DESC NULLS LAST`,
      random: Prisma.sql`md5(${q.seed || ""} || w.id::text)`,
      bingeable: Prisma.sql`COALESCE(m.view_count,0) DESC`,
    };
    const rows = await tx.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT w.id FROM works w LEFT JOIN public_work_metrics m ON m.work_id=w.id WHERE ${filter} ORDER BY ${ranking[q.sort]},lower(w.title),w.id LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
    );
    const [n] = await tx.$queryRaw<{ total: bigint }[]>(
      Prisma.sql`SELECT count(*) AS total FROM works w WHERE ${filter}`,
    );
    return { ids: rows.map((r) => r.id), total: n.total, seed: q.seed };
  }
  async sources(tx: DbTx, ids: string[]): Promise<PublicWorkSource[]> {
    if (!ids.length) return [];
    const rows = await tx.work.findMany({
      where: { id: { in: ids } },
      select: publicSelect,
    });
    const metrics = await tx.$queryRaw<any[]>(
      Prisma.sql`SELECT w.id,COALESCE(m.view_count,0) AS views,COALESCE(m.bookmark_count,0) AS bookmarks,CASE WHEN COALESCE(m.rating_dirty_generation,0)>COALESCE(m.rating_published_generation,0) THEN COALESCE((SELECT count(*) FROM user_work_states uws WHERE uws.work_id=w.id AND uws.bookmarked AND uws.rating_tenths IS NOT NULL),0) ELSE COALESCE(m.rating_count,0) END AS votes,CASE WHEN COALESCE(m.rating_dirty_generation,0)>COALESCE(m.rating_published_generation,0) THEN (SELECT ROUND(SUM(uws.rating_tenths)::numeric/NULLIF(COUNT(*)::numeric*10,0),2) FROM user_work_states uws WHERE uws.work_id=w.id AND uws.bookmarked AND uws.rating_tenths IS NOT NULL) ELSE ROUND(m.rating_sum_tenths::numeric/NULLIF(m.rating_count::numeric*10,0),2) END AS rating,(SELECT max(c.published_at) FROM chapters c WHERE c.work_id=w.id AND c.published_revision_id IS NOT NULL) AS updated FROM works w LEFT JOIN public_work_metrics m ON m.work_id=w.id WHERE w.id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})`,
    );
    const owners = [...new Set(rows.map((r) => r.ownerId))];
    const stats = await this.statistics(tx, owners);
    return ids.flatMap((id) => {
      const row = rows.find((r) => r.id === id);
      return row
        ? [
            {
              ...row,
              metrics: metrics.find((m) => m.id === id),
              statistics: stats.find((s) => s.owner_id === row.ownerId),
            },
          ]
        : [];
    });
  }
  async statistics(tx: DbTx, owners: string[]) {
    if (!owners.length) return [];
    return tx.$queryRaw<any[]>(
      Prisma.sql`SELECT w.owner_id,count(*) AS works,sum(w.published_chapter_count) AS chapters FROM works w WHERE ${publicEligibility("w")} AND w.owner_id IN (${Prisma.join(owners.map((id) => Prisma.sql`${id}::uuid`))}) GROUP BY w.owner_id`,
    );
  }
  async current(tx: DbTx, ids: string[], mode: "safe" | "all") {
    if (!ids.length) return [];
    return tx.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT w.id FROM works w WHERE w.id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) AND ${publicEligibility("w", mode)}`,
    );
  }
  async resolve(
    tx: DbTx,
    selector: { id: string } | { medium: string; slug: string },
    mode: "safe" | "all",
  ) {
    const [r] = await tx.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT w.id FROM works w WHERE ${publicEligibility("w", mode)} AND ${"id" in selector ? Prisma.sql`w.id=${selector.id}::uuid` : Prisma.sql`w.medium=${selector.medium} AND w.slug=${selector.slug}`}`,
    );
    return r?.id;
  }
}
