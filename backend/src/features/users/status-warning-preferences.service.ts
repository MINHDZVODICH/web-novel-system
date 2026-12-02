import { Inject, Injectable } from "@nestjs/common";
import { z } from "zod";
import {
  DatabaseService,
  type DbTx,
} from "../../core/database/database.service";
import { UsersService } from "./users.service";
import type { Principal } from "../../shared/contracts/auth";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
const schema = z.object({ dismissed: z.boolean() }).strict();
@Injectable()
export class StatusWarningPreferencesService {
  constructor(
    @Inject(DatabaseService) readonly db: DatabaseService,
    @Inject(UsersService) readonly users: UsersService,
  ) {}
  private async read(tx: DbTx, p: Principal) {
    const rows = await tx.statusWarningPreference.findMany({
      where: { userId: p.userId },
    });
    return {
      completed: rows.some((r) => r.status === "completed" && r.dismissed),
      hiatus: rows.some((r) => r.status === "hiatus" && r.dismissed),
    };
  }
  async get(p: Principal) {
    return this.db.transaction(async (tx) => {
      await this.users.assertSession(tx, p);
      return this.read(tx, p);
    });
  }
  async set(p: Principal, status: string, body: unknown) {
    const r = schema.safeParse(body);
    if (!["completed", "hiatus"].includes(status) || !r.success)
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "Choose a valid status warning preference.",
      );
    return this.db.transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id=${p.userId}::uuid FOR UPDATE`;
      await this.users.assertSession(tx, p);
      await tx.statusWarningPreference.upsert({
        where: { userId_status: { userId: p.userId, status } },
        create: { userId: p.userId, status, dismissed: r.data.dismissed },
        update: { dismissed: r.data.dismissed },
      });
      return this.read(tx, p);
    });
  }
}
