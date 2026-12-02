import type { DbTx } from "../../core/database/database.service";
export type PublicReaderWork = {
  id: string;
  ownerId: string;
  medium: "novel" | "comic";
};
export interface PublicReaderAccess {
  lockPublic(tx: DbTx, workId: string): Promise<PublicReaderWork | null>;
  lockExisting(tx: DbTx, workId: string): Promise<boolean>;
}
export const PUBLIC_READER_ACCESS = Symbol("PublicReaderAccess");
