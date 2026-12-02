import { Inject, Injectable } from "@nestjs/common";
import { DatabaseService } from "../../core/database/database.service";
import {
  CHAPTER_WORK_ACCESS,
  type ChapterWorkAccess,
} from "../../shared/contracts/chapters";
import type { Principal } from "../../shared/contracts/auth";
import type { MediaVisibility } from "../../shared/contracts/media";
@Injectable()
export class ChapterMediaVisibility implements MediaVisibility {
  constructor(
    @Inject(DatabaseService) readonly db: DatabaseService,
    @Inject(CHAPTER_WORK_ACCESS) readonly works: ChapterWorkAccess,
  ) {}
  async canReadAsset(p: Principal | null, id: string) {
    const a = await this.db.client.mediaAsset.findUnique({ where: { id } });
    if (!a || a.purpose !== "chapter_page" || !a.workId) return false;
    const w = await this.works.findReadable(
      this.db.client,
      p?.userId ?? null,
      a.workId,
    );
    if (!w) return false;
    if (p?.userId === a.ownerId && w.ownerId === p.userId) return true;
    const rows = await this.db.client.$queryRaw<
      { id: string }[]
    >`SELECT c.id FROM chapters c JOIN chapter_asset_references r ON r.revision_id=c.published_revision_id WHERE c.work_id=${w.id}::uuid AND r.asset_id=${a.id}::uuid LIMIT 1`;
    return rows.length > 0;
  }
}
