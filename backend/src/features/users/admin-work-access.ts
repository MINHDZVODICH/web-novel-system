import { Inject, Injectable } from "@nestjs/common";
import { UsersService } from "./users.service";
import type { DbTx } from "../../core/database/database.service";
import type { Principal } from "../../shared/contracts/auth";
import type { AdminWorkAccess } from "../../shared/contracts/author-access";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
@Injectable()
export class AdminWorkGate implements AdminWorkAccess {
  constructor(@Inject(UsersService) readonly users: UsersService) {}
  async assertAllowed(tx: DbTx, p: Principal) {
    await tx.$queryRaw`SELECT id FROM users WHERE id=${p.userId}::uuid FOR UPDATE`;
    const user = await this.users.assertSession(tx, p);
    if (user.role !== "admin")
      throw new ApiFailure(
        403,
        "ADMIN_403",
        "Administrator access is required.",
      );
  }
}
