import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { DbTx } from "../../core/database/database.service";
import type { StatisticsAggregate } from "./work-statistics.dto";
@Injectable()
export class WorkStatisticsRepository {
  async read(
    tx: DbTx,
    ownerId: string,
    workId: string,
  ): Promise<StatisticsAggregate | null> {
    const [work] = await tx.$queryRaw<
      { id: string; title: string; medium: "novel" | "comic" }[]
    >`SELECT id,title,medium FROM works WHERE id=${workId}::uuid AND owner_id=${ownerId}::uuid AND deleted_at IS NULL`;
    if (!work) return null;
    const identity = (alias: string) =>
      Prisma.sql`(SELECT COALESCE(jsonb_agg(COALESCE(e.page->>'assetId','pending:'||(e.page->>'clientPageId')) ORDER BY e.ordinal),'[]'::jsonb) FROM jsonb_array_elements(${Prisma.raw(alias)}.content->'pages') WITH ORDINALITY e(page,ordinal))`;
    const same = Prisma.sql`p.id IS NOT NULL AND d.title=p.title AND d.content->>'kind'=p.content->>'kind' AND CASE WHEN d.content->>'kind'='text' THEN d.content->'body'=p.content->'body' ELSE ${identity("d")}=${identity("p")} END`;
    const [counts] = await tx.$queryRaw<
      {
        totalChapters: bigint;
        publishedChapters: bigint;
        draftChapters: bigint;
        scheduledChapters: bigint;
        manuscriptCharacters: bigint;
      }[]
    >(Prisma.sql`
   WITH state AS (
    SELECT c.*,d.content, (${same}) AS same,
     EXISTS(SELECT 1 FROM chapter_schedules s WHERE s.chapter_id=c.id AND s.revision_id=c.scheduled_revision_id AND s.state IN ('queued','blocked','retry')) AS scheduled
    FROM chapters c JOIN chapter_revisions d ON d.id=c.draft_revision_id LEFT JOIN chapter_revisions p ON p.id=c.published_revision_id WHERE c.work_id=${workId}::uuid
   ) SELECT count(*)::bigint AS "totalChapters",
    count(*) FILTER(WHERE published_revision_id IS NOT NULL AND published_at IS NOT NULL)::bigint AS "publishedChapters",
    count(*) FILTER(WHERE NOT scheduled AND NOT same)::bigint AS "draftChapters",
    count(*) FILTER(WHERE scheduled)::bigint AS "scheduledChapters",
    COALESCE(sum(CASE WHEN content->>'kind'='text' THEN char_length(content->>'body')+regexp_count(content->>'body',U&'[\\+010000-\\+10FFFF]') ELSE 0 END),0)::bigint AS "manuscriptCharacters" FROM state`);
    let pages = { manuscriptPages: 0n, manuscriptBytes: 0n, invalidAssets: 0n };
    if (work.medium === "comic") {
      [pages] = await tx.$queryRaw<(typeof pages)[]>(Prisma.sql`
    SELECT count(*) FILTER(WHERE a.state='ready')::bigint AS "manuscriptPages",
     COALESCE(sum(a.size_bytes) FILTER(WHERE a.state='ready'),0)::bigint AS "manuscriptBytes",
     count(*) FILTER(WHERE slot.asset_id IS NOT NULL AND (a.id IS NULL OR a.owner_id<>${ownerId}::uuid OR a.work_id IS DISTINCT FROM ${workId}::uuid OR a.purpose<>'chapter_page' OR (a.state='ready' AND (a.size_bytes IS NULL OR a.size_bytes<0))))::bigint AS "invalidAssets"
    FROM chapters c JOIN chapter_page_slots slot ON slot.revision_id=c.draft_revision_id LEFT JOIN media_assets a ON a.id=slot.asset_id WHERE c.work_id=${workId}::uuid`);
    }
    return {
      workId: work.id,
      title: work.title,
      medium: work.medium,
      ...counts,
      manuscriptCharacters:
        work.medium === "novel" ? counts.manuscriptCharacters : null,
      manuscriptPages: work.medium === "comic" ? pages.manuscriptPages : null,
      manuscriptBytes: work.medium === "comic" ? pages.manuscriptBytes : null,
      invalidAssets: pages.invalidAssets,
    };
  }
}
