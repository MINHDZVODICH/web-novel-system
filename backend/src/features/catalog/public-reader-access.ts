import { Injectable } from "@nestjs/common";
import type { DbTx } from "../../core/database/database.service";
import type {
  PublicReaderAccess,
  PublicReaderWork,
} from "../../shared/contracts/reader-access";
import { Prisma } from "@prisma/client";
import { publicEligibility } from "./public-work-policy";
@Injectable()
export class CatalogPublicReaderAccess implements PublicReaderAccess {
  async lockExisting(tx: DbTx, id: string) {
    const rows = await tx.$queryRaw<
      any[]
    >`SELECT id FROM works WHERE id=${id}::uuid FOR SHARE`;
    return rows.length > 0;
  }
  async lockPublic(tx: DbTx, id: string): Promise<PublicReaderWork | null> {
    await this.lockExisting(tx, id);
    const [w] = await tx.$queryRaw<PublicReaderWork[]>(
      Prisma.sql`SELECT w.id,w.owner_id AS "ownerId",w.medium FROM works w WHERE w.id=${id}::uuid AND ${publicEligibility("w")}`,
    );
    return w || null;
  }
}
