import { Injectable } from "@nestjs/common";
import type { DbTx } from "../../core/database/database.service";
export type StateRow = {
  bookmarked: boolean;
  status: string | null;
  rating_tenths: number | null;
  version: number;
  updated_at: Date;
};
@Injectable()
export class LibraryRepository {
  async lock(tx: DbTx, user: string, work: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${user + ":" + work},0))`;
  }
  async get(tx: DbTx, user: string, work: string) {
    const [r] = await tx.$queryRaw<
      StateRow[]
    >`SELECT bookmarked,status,rating_tenths,version,updated_at FROM user_work_states WHERE user_id=${user}::uuid AND work_id=${work}::uuid`;
    return r || null;
  }
  async save(
    tx: DbTx,
    user: string,
    work: string,
    r: Omit<StateRow, "updated_at">,
    now: Date,
  ) {
    await tx.$executeRaw`INSERT INTO user_work_states(user_id,work_id,bookmarked,status,rating_tenths,version,updated_at) VALUES(${user}::uuid,${work}::uuid,${r.bookmarked},${r.status},${r.rating_tenths},${r.version},${now}) ON CONFLICT(user_id,work_id) DO UPDATE SET bookmarked=EXCLUDED.bookmarked,status=EXCLUDED.status,rating_tenths=EXCLUDED.rating_tenths,version=EXCLUDED.version,updated_at=EXCLUDED.updated_at`;
  }
}
