import { Inject, Injectable } from "@nestjs/common";
import {
  DatabaseService,
  type DbTx,
} from "../../core/database/database.service";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
@Injectable()
export class ChaptersRepository {
  constructor(@Inject(DatabaseService) readonly db: DatabaseService) {}
  async lock(tx: DbTx, workId: string, id: string) {
    await tx.$queryRaw`SELECT id FROM chapters WHERE id=${id}::uuid AND work_id=${workId}::uuid FOR UPDATE`;
    const c = await tx.chapter.findFirst({ where: { id, workId } });
    if (!c) throw new ApiFailure(404, "CHAPTER_404", "Chapter not found.");
    return c;
  }
}
