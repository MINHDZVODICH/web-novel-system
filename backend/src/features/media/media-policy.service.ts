import { Inject, Injectable } from "@nestjs/common";
import {
  DatabaseService,
  type DbTx,
} from "../../core/database/database.service";
import type { ChapterMediaPolicy } from "../../shared/contracts/chapters";
@Injectable()
export class MediaPolicyReader {
  constructor(@Inject(DatabaseService) readonly db: DatabaseService) {}
  async current(tx: DbTx = this.db.client): Promise<ChapterMediaPolicy> {
    const p = await tx.chapterMediaPolicyCurrent.findUniqueOrThrow({
      where: { name: "chapter_pages" },
    });
    return this.byVersion(p.version, tx);
  }
  async byVersion(
    version: number,
    tx: DbTx = this.db.client,
  ): Promise<ChapterMediaPolicy> {
    const p = await tx.chapterMediaPolicy.findUniqueOrThrow({
      where: { version },
    });
    return {
      ...(p.rules as Omit<ChapterMediaPolicy, "version">),
      version: p.version,
    };
  }
}
