import { Prisma } from "@prisma/client";
import { publicEligibility } from "../../shared/policies/public-work";
import { Injectable } from "@nestjs/common";
import type { DbTx } from "../../core/database/database.service";
@Injectable()
export class HistoryRepository {
  async lock(tx: DbTx, user: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`history:${user}`},0))`;
  }
  async receipt(tx: DbTx, user: string, id: string) {
    const [r] = await tx.$queryRaw<
      any[]
    >`SELECT * FROM history_receipts WHERE user_id=${user}::uuid AND event_id=${id}::uuid`;
    return r;
  }
  async entry(tx: DbTx, user: string, work: string) {
    const [r] = await tx.$queryRaw<
      any[]
    >`SELECT h.work_id AS "workId",h.chapter_id AS "chapterId",c.number,p.percent,h.updated_at AS "updatedAt" FROM reading_history h JOIN reading_progress p ON p.user_id=h.user_id AND p.chapter_id=h.chapter_id JOIN chapters c ON c.id=h.chapter_id AND c.published_revision_id IS NOT NULL AND c.published_at IS NOT NULL WHERE h.user_id=${user}::uuid AND h.work_id=${work}::uuid AND h.deleted_at IS NULL`;
    return r
      ? { ...r, number: Number(r.number), updatedAt: r.updatedAt.toISOString() }
      : null;
  }
  async list(tx: DbTx, user: string, q: { page: number; limit: number; q?: string; order?: "newest" | "oldest" }) {
    const titleFilter = q.q ? Prisma.sql`AND strpos(lower(w.title), lower(${q.q})) > 0` : Prisma.empty;
    const direction = q.order === "oldest" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const from = Prisma.sql`FROM reading_history h JOIN reading_progress p ON p.user_id=h.user_id AND p.chapter_id=h.chapter_id JOIN chapters c ON c.id=h.chapter_id AND c.work_id=h.work_id JOIN chapter_revisions r ON r.id=c.published_revision_id JOIN works w ON w.id=h.work_id WHERE h.user_id=${user}::uuid AND h.deleted_at IS NULL AND c.published_at IS NOT NULL AND ${publicEligibility("w")} ${titleFilter}`;
    const rows = await tx.$queryRaw<any[]>(
      Prisma.sql`SELECT h.work_id AS "workId",h.chapter_id AS "chapterId",c.number,r.title AS "chapterTitle",p.percent,h.updated_at AS "updatedAt" ${from} ORDER BY h.updated_at ${direction},h.work_id LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
    );
    const [n] = await tx.$queryRaw<{ total: bigint }[]>(
      Prisma.sql`SELECT count(*) AS total ${from}`,
    );
    const total = Number(n.total);
    if (!Number.isSafeInteger(total)) throw new Error("History count overflow");
    return {
      items: rows.map((r) => ({
        ...r,
        number: Number(r.number),
        updatedAt: r.updatedAt.toISOString(),
      })),
      total,
    };
  }
  async save(
    tx: DbTx,
    user: string,
    work: string,
    chapter: string,
    percent: number,
    at: Date,
  ) {
    await tx.$executeRaw`INSERT INTO reading_progress(user_id,work_id,chapter_id,percent,updated_at) VALUES(${user}::uuid,${work}::uuid,${chapter}::uuid,${percent},${at}) ON CONFLICT(user_id,chapter_id) DO UPDATE SET percent=GREATEST(reading_progress.percent,EXCLUDED.percent),updated_at=EXCLUDED.updated_at`;
    await tx.$executeRaw`INSERT INTO reading_history(user_id,work_id,chapter_id,updated_at) VALUES(${user}::uuid,${work}::uuid,${chapter}::uuid,${at}) ON CONFLICT(user_id,work_id) DO UPDATE SET chapter_id=EXCLUDED.chapter_id,updated_at=EXCLUDED.updated_at,deleted_at=NULL,batch_id=NULL`;
  }
  async remember(
    tx: DbTx,
    user: string,
    work: string,
    id: string,
    hash: string,
    result: unknown,
    at: Date,
  ) {
    await tx.$executeRaw`INSERT INTO history_receipts(user_id,event_id,work_id,payload_hash,outcome,created_at) VALUES(${user}::uuid,${id}::uuid,${work}::uuid,${hash},${JSON.stringify(result)}::jsonb,${at})`;
  }
}
