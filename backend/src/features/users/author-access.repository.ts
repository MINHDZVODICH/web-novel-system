import { Injectable } from "@nestjs/common";
import type { DbTx } from "../../core/database/database.service";
@Injectable()
export class AuthorAccessRepository {
  async lockUser(tx: DbTx, id: string) {
    await tx.$queryRaw`SELECT id FROM users WHERE id=${id}::uuid FOR UPDATE`;
  }
  async grant(tx: DbTx, userId: string, version: number, now: Date) {
    const previous = await tx.authorAccess.findUnique({ where: { userId } });
    await tx.authorAcceptance.upsert({
      where: {
        userId_policySlug_termsVersion: {
          userId,
          policySlug: "author-terms",
          termsVersion: version,
        },
      },
      create: { userId, termsVersion: version, acceptedAt: now },
      update: {},
    });
    if (!previous) {
      await tx.authorAccess.create({ data: { userId, grantedAt: now } });
      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: "author.enabled",
          resourceType: "user",
          resourceId: userId,
          metadata: { termsVersion: version },
        },
      });
      await tx.user.updateMany({
        where: { id: userId, role: "member" },
        data: { version: { increment: 1 } },
      });
    }
  }
}
