import { Inject, Injectable } from "@nestjs/common";
import { z } from "zod";
import type { DbTx } from "../../core/database/database.service";
import {
  AUTHOR_WRITE_ACCESS,
  ADMIN_WORK_ACCESS,
  type AuthorWriteAccess,
  type AdminWorkAccess,
} from "../../shared/contracts/author-access";
import type { Principal } from "../../shared/contracts/auth";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
const common = {
  expectedVersion: z.number().int().positive(),
  reason: z.string().trim().min(1).max(1000),
};
export function parseAdminAction(kind: "hide" | "delete", body: unknown) {
  const schema =
    kind === "hide"
      ? z.object({ ...common, visibility: z.literal("hidden") }).strict()
      : z
          .object({ ...common, confirmationTitle: z.string().max(100) })
          .strict();
  const r = schema.safeParse(body);
  if (!r.success)
    throw new ApiFailure(
      400,
      "VALIDATION_400",
      "Provide a valid admin action, current version and reason.",
    );
  const { reason, ...input } = r.data;
  return { reason, input };
}
@Injectable()
export class WorkActionPolicy {
  constructor(
    @Inject(AUTHOR_WRITE_ACCESS) readonly writes: AuthorWriteAccess,
    @Inject(ADMIN_WORK_ACCESS) readonly admins: AdminWorkAccess,
  ) {}
  assertActor(tx: DbTx, p: Principal, admin = false) {
    return admin
      ? this.admins.assertAllowed(tx, p)
      : this.writes.assertAllowed(tx, p);
  }
  async lock(tx: DbTx, p: Principal, id: string, admin = false) {
    await this.assertActor(tx, p, admin);
    await tx.$queryRaw`SELECT id FROM works WHERE id=${id}::uuid FOR UPDATE`;
    const w = await tx.work.findUnique({ where: { id } });
    if (!w || w.deletedAt || (!admin && (w.ownerId !== p.userId || w.locked)))
      throw new ApiFailure(404, "WORK_404", "Story not found.");
    return w;
  }
}
