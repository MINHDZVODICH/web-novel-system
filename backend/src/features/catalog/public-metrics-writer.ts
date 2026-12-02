import { Inject, Injectable } from "@nestjs/common";
import {
  DatabaseService,
  type DbTx,
} from "../../core/database/database.service";
import type { PublicMetricsWrite } from "../../shared/contracts/public-metrics";
@Injectable()
export class CatalogPublicMetricsWriter implements PublicMetricsWrite {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}
  async recordEligibleView(tx: DbTx, id: string, at: Date) {
    await tx.$executeRaw`INSERT INTO public_work_metrics(work_id,view_count) VALUES(${id}::uuid,1) ON CONFLICT(work_id) DO UPDATE SET view_count=public_work_metrics.view_count+1`;
    const bucket = new Date(Math.floor(at.getTime() / 60000) * 60000);
    await tx.$executeRaw`INSERT INTO public_work_view_minute_buckets(work_id,bucket_at,views) VALUES(${id}::uuid,${bucket},1) ON CONFLICT(work_id,bucket_at) DO UPDATE SET views=public_work_view_minute_buckets.views+1`;
    const day = at.toISOString().slice(0, 10);
    await tx.$executeRaw`INSERT INTO public_work_view_daily_buckets(work_id,day,views) VALUES(${id}::uuid,${day}::date,1) ON CONFLICT(work_id,day) DO UPDATE SET views=public_work_view_daily_buckets.views+1`;
  }
  async bookmarkDelta(tx: DbTx, id: string, delta: -1 | 1) {
    await tx.$executeRaw`INSERT INTO public_work_metrics(work_id) VALUES(${id}::uuid) ON CONFLICT(work_id) DO NOTHING`;
    await tx.$executeRaw`UPDATE public_work_metrics SET bookmark_count=bookmark_count+${delta}::bigint WHERE work_id=${id}::uuid`;
  }
  async markRatingDirty(tx: DbTx, id: string, _at: Date) {
    await tx.$executeRaw`INSERT INTO public_work_metrics(work_id,rating_dirty_generation) VALUES(${id}::uuid,1) ON CONFLICT(work_id) DO UPDATE SET rating_dirty_generation=public_work_metrics.rating_dirty_generation+1`;
  }
  async dirtyRatings(limit: number, afterWorkId?: string) {
    return this.db.client.$queryRaw<
      { workId: string; generation: bigint }[]
    >`SELECT work_id AS "workId",rating_dirty_generation AS generation FROM public_work_metrics WHERE rating_dirty_generation>rating_published_generation AND (${afterWorkId ?? null}::uuid IS NULL OR work_id>${afterWorkId ?? null}::uuid) ORDER BY work_id LIMIT ${limit}`;
  }
  async replaceRating(
    tx: DbTx,
    id: string,
    g: bigint,
    s: { sumTenths: bigint; count: bigint; asOf: Date },
  ) {
    return (
      (await tx.$executeRaw`UPDATE public_work_metrics SET rating_sum_tenths=${s.sumTenths},rating_count=${s.count},rating_as_of=${s.asOf},rating_published_generation=${g} WHERE work_id=${id}::uuid AND rating_dirty_generation=${g} AND rating_published_generation<${g}`) >
      0
    );
  }
}
