import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { DbTx } from "../../core/database/database.service";
import type { ReadingActor } from "./reading.dto";
export type ReadingEventRow = {
  id: string;
  actor_key: string;
  user_id: string | null;
  work_id: string;
  chapter_id: string;
  revision_id: string | null;
  owner_id: string;
  ticket_id: string | null;
  base_view_event_id: string | null;
  kind: "view" | "complete";
  day: Date;
  event_at: Date;
  state: "eligible" | "quarantined" | "rejected";
  reason_code: string;
  version: number;
};
export const dayKey = (d: Date | string) =>
  d instanceof Date ? d.toISOString().slice(0, 10) : d.slice(0, 10);
@Injectable()
export class ReadingEventRepository {
  async actorLock(tx: DbTx, key: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"reader:" + key},0))`;
  }
  async receipt(tx: DbTx, key: string, id: string) {
    const [r] = await tx.$queryRaw<
      any[]
    >`SELECT * FROM reading_receipts WHERE actor_key=${key} AND event_id=${id}::uuid`;
    return r;
  }
  async find(
    tx: DbTx,
    key: string,
    chapterId: string,
    day: string,
    kind: string,
  ) {
    const [r] = await tx.$queryRaw<
      ReadingEventRow[]
    >`SELECT * FROM reading_events WHERE actor_key=${key} AND chapter_id=${chapterId}::uuid AND day=${day}::date AND kind=${kind}`;
    return r;
  }
  async insert(
    tx: DbTx,
    actor: ReadingActor,
    t: any,
    kind: "view" | "complete",
    day: string,
    now: Date,
    state: "eligible" | "quarantined",
    base: string | null,
  ) {
    const [row] = await tx.$queryRaw<
      ReadingEventRow[]
    >`INSERT INTO reading_events(id,actor_key,user_id,work_id,chapter_id,revision_id,owner_id,ticket_id,base_view_event_id,kind,day,event_at,state,reason_code) VALUES(${randomUUID()}::uuid,${actor.key},${actor.kind === "member" ? actor.userId : null}::uuid,${t.work_id}::uuid,${t.chapter_id}::uuid,${t.revision_id}::uuid,${t.owner_id}::uuid,${t.id}::uuid,${base}::uuid,${kind},${day}::date,${now},${state},${state === "quarantined" ? "CHAPTER_BURST" : ""}) RETURNING *`;
    return row;
  }
  async saveReceipt(
    tx: DbTx,
    key: string,
    eventId: string,
    workId: string,
    payloadHash: string,
    outcome: unknown,
    at: Date,
  ) {
    await tx.$executeRaw`INSERT INTO reading_receipts(actor_key,event_id,work_id,payload_hash,outcome,created_at) VALUES(${key},${eventId}::uuid,${workId}::uuid,${payloadHash},${JSON.stringify(outcome)}::jsonb,${at})`;
  }
  async achievement(tx: DbTx, row: ReadingEventRow) {
    const account = row.kind === "view" ? row.owner_id : row.user_id;
    if (!account) return;
    const reader = row.kind === "complete" ? 1 : 0,
      author = row.kind === "view" ? 1 : 0;
    await tx.$executeRaw`INSERT INTO actor_daily_achievements(account_id,day,reader_completed_count,author_view_count) VALUES(${account}::uuid,${dayKey(row.day)}::date,${reader},${author}) ON CONFLICT(account_id,day) DO UPDATE SET reader_completed_count=actor_daily_achievements.reader_completed_count+EXCLUDED.reader_completed_count,author_view_count=actor_daily_achievements.author_view_count+EXCLUDED.author_view_count`;
  }
}
