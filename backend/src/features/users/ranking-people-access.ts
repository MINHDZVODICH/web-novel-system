import { Injectable } from "@nestjs/common";
import type { DbTx } from "../../core/database/database.service";
import type {
  RankingPeopleAccess,
  RankingPerson,
} from "../../shared/contracts/rankings";
@Injectable()
export class UsersRankingPeopleAccess implements RankingPeopleAccess {
  async current(tx: DbTx, ids: string[]): Promise<RankingPerson[]> {
    const result: RankingPerson[] = [];
    const unique = [...new Set(ids)];
    for (let i = 0; i < unique.length; i += 500) {
      const rows = await tx.user.findMany({
        where: {
          id: { in: unique.slice(i, i + 500) },
          status: "active",
          identityState: "ready",
        },
        select: { id: true, username: true, displayName: true, penName: true },
      });
      result.push(...rows.map((r) => ({ ...r, avatarUrl: null })));
    }
    return result;
  }
}
