import { Inject, Injectable } from "@nestjs/common";
import {
  DatabaseService,
  type DbTx,
} from "../../core/database/database.service";
@Injectable()
export class MediaRepository {
  constructor(@Inject(DatabaseService) readonly db: DatabaseService) {}
  find(id: string) {
    return this.db.client.mediaAsset.findUnique({ where: { id } });
  }
  async lock(tx: DbTx, id: string) {
    await tx.$queryRaw`SELECT id FROM media_assets WHERE id=${id}::uuid FOR UPDATE`;
    return tx.mediaAsset.findUnique({ where: { id } });
  }
}
