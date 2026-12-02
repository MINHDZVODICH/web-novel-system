import { Prisma } from "@prisma/client";
import type { DbTx } from "../../core/database/database.service";
/** FK parent checks must not acquire user locks after an author holds user→work. */
export async function lockReaderUsers(
  tx: DbTx,
  ids: readonly (string | null | undefined)[],
) {
  const users = [...new Set(ids.filter((id): id is string => !!id))].sort();
  if (!users.length) return;
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM users WHERE id IN (${Prisma.join(users.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR KEY SHARE`,
  );
}
