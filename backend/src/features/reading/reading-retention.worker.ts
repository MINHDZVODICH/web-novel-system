import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { DatabaseService } from "../../core/database/database.service";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
/** Identifiers are internal constants. Parent work locks precede every dependent row. */
@Injectable()
export class ReadingRetentionWorker {
  constructor(
    @Inject(DatabaseService) private db: DatabaseService,
    @Inject(CLOCK) private clock: Clock,
  ) {}
  async runOnce({ limit = 100 }: { limit?: number } = {}) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000)
      throw new RangeError("limit must be 1..1000");
    const now = this.clock.now(),
      before = (days: number) => new Date(now.getTime() - days * 86400000);
    return this.db.transaction(async (tx) => {
      const [lease] = await tx.$queryRaw<
        { ok: boolean }[]
      >`SELECT pg_try_advisory_xact_lock(hashtextextended('reading:retention',0)) AS ok`;
      if (!lease.ok) return { removed: 0 };
      const scoped: [string, Prisma.Sql][] = [
        ["reading_receipts", Prisma.sql`created_at<${before(35)}`],
        ["history_receipts", Prisma.sql`created_at<${before(35)}`],
        ["reading_tickets", Prisma.sql`expires_at<${before(1)}`],
        ["reading_events", Prisma.sql`event_at<${before(35)}`],
        ["public_work_view_minute_buckets", Prisma.sql`bucket_at<${before(8)}`],
        [
          "public_work_view_daily_buckets",
          Prisma.sql`day<${before(100).toISOString().slice(0, 10)}::date`,
        ],
      ];
      const candidates = new Set<string>();
      for (const [table, predicate] of scoped) {
        const rows = await tx.$queryRaw<{ work_id: string }[]>(
          Prisma.sql`SELECT DISTINCT work_id FROM ${Prisma.raw(table)} WHERE ${predicate} LIMIT ${limit}`,
        );
        for (const r of rows) candidates.add(r.work_id);
      }
      // Author/admin mutations lock their actor before the work. RI SET NULL
      // updates may recheck event user FKs, so acquire compatible user locks first.
      if (candidates.size)
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM users WHERE id IN(SELECT owner_id FROM works WHERE id IN (${Prisma.join([...candidates].map((id) => Prisma.sql`${id}::uuid`))}) UNION SELECT user_id FROM reading_events WHERE user_id IS NOT NULL AND work_id IN (${Prisma.join([...candidates].map((id) => Prisma.sql`${id}::uuid`))})) ORDER BY id FOR KEY SHARE`,
        );
      const works = candidates.size
        ? await tx.$queryRaw<{ id: string }[]>(
            Prisma.sql`SELECT id FROM works WHERE id IN (${Prisma.join([...candidates].map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE SKIP LOCKED`,
          )
        : [];
      const allowed = works.length
        ? Prisma.sql`work_id IN (${Prisma.join(works.map((w) => Prisma.sql`${w.id}::uuid`))})`
        : Prisma.sql`false`;
      await tx.$executeRaw(
        Prisma.sql`UPDATE reading_events SET state='rejected',reason_code='RETENTION_EXPIRED',version=version+1,reviewed_at=${now} WHERE id IN(SELECT id FROM reading_events WHERE ${allowed} AND state='quarantined' AND event_at<${before(35)} ORDER BY event_at LIMIT ${limit} FOR UPDATE SKIP LOCKED)`,
      );
      const remove = async (table: string, predicate: Prisma.Sql, n = limit) =>
        tx.$executeRaw(
          Prisma.sql`DELETE FROM ${Prisma.raw(table)} WHERE ctid IN(SELECT ctid FROM ${Prisma.raw(table)} WHERE ${predicate} LIMIT ${n} FOR UPDATE SKIP LOCKED)`,
        );
      let removed = 0;
      for (const [table, predicate] of scoped) {
        if (table === "reading_events") continue;
        removed += await remove(table, Prisma.sql`${allowed} AND ${predicate}`);
      }
      const completed = await remove(
        "reading_events",
        Prisma.sql`${allowed} AND kind='complete' AND event_at<${before(35)}`,
      );
      removed += completed;
      // Preserve the base evidence until every referring completion has retired.
      if (completed < limit)
        removed += await remove(
          "reading_events",
          Prisma.sql`${allowed} AND kind='view' AND event_at<${before(35)} AND NOT EXISTS(SELECT 1 FROM reading_events dependent WHERE dependent.base_view_event_id=reading_events.id)`,
          limit - completed,
        );
      const independent: [string, Prisma.Sql][] = [
        ["reading_rate_buckets", Prisma.sql`bucket_at<${before(2)}`],
        ["reading_distinct_chapters", Prisma.sql`bucket_at<${before(2)}`],
        ["reading_actor_holds", Prisma.sql`hold_until<${now}`],
        ["reader_guests", Prisma.sql`expires_at<${now}`],
      ];
      for (const [table, predicate] of independent)
        removed += await remove(table, predicate);
      return { removed };
    });
  }
}
