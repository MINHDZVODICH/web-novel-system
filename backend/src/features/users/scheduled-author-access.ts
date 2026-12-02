import { Inject, Injectable } from "@nestjs/common";
import type { DbTx } from "../../core/database/database.service";
import { type ScheduledAuthorAccess } from "../../shared/contracts/chapters";
import { UsersService } from "./users.service";
@Injectable()
export class ScheduledAuthorGate implements ScheduledAuthorAccess {
  constructor(@Inject(UsersService) private readonly users: UsersService) {}
  async checkAndLock(tx: DbTx, userId: string) {
    await tx.$queryRaw`SELECT id FROM users WHERE id=${userId}::uuid FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user)
      return { allowed: false, reason: "The author account is unavailable." };
    const caps = await this.users.capabilities(tx, user);
    return {
      allowed: caps.canCreateWork,
      reason: caps.canCreateWork
        ? null
        : "Author access is currently restricted.",
    };
  }
}
