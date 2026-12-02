import { Inject, Injectable } from "@nestjs/common";
import {
  DatabaseService,
  type DbTx,
} from "../../core/database/database.service";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import {
  POLICY_ACCESS,
  type PolicyAccess,
} from "../../shared/contracts/policies";
import type { Principal } from "../../shared/contracts/auth";
import type {
  AuthorReadAccess,
  AuthorWriteAccess,
} from "../../shared/contracts/author-access";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { UsersService } from "./users.service";
import { AuthorAccessRepository } from "./author-access.repository";
@Injectable()
export class AuthorAccessService
  implements AuthorReadAccess, AuthorWriteAccess
{
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(AuthorAccessRepository)
    private readonly repo: AuthorAccessRepository,
    @Inject(POLICY_ACCESS) private readonly policies: PolicyAccess,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}
  assertAllowed(p: Principal): Promise<void>;
  assertAllowed(tx: DbTx, p: Principal): Promise<void>;
  async assertAllowed(
    first: Principal | DbTx,
    second?: Principal,
  ): Promise<void> {
    const tx = second ? (first as DbTx) : this.db.client;
    const p = second || (first as Principal);
    if (second) await this.repo.lockUser(tx, p.userId);
    const user = await this.users.assertSession(tx, p);
    const caps = await this.users.capabilities(tx, user);
    if (second ? !caps.canCreateWork : !caps.canAuthor)
      throw new ApiFailure(
        403,
        "AUTHOR_403",
        second
          ? "You cannot create or edit novels with your current author access."
          : "Author access is required.",
      );
  }
  async enable(p: Principal, version: number) {
    return this.db.transaction(async (tx) => {
      await this.repo.lockUser(tx, p.userId);
      const user = await this.users.assertSession(tx, p);
      const caps = await this.users.capabilities(tx, user);
      const grant = await tx.authorAccess.findUnique({
        where: { userId: p.userId },
      });
      if (grant?.state === "revoked" || caps.authorRestriction.kind !== "none")
        throw new ApiFailure(
          403,
          "AUTHOR_403",
          "You cannot enable author access for this account.",
        );
      const terms = await this.policies.lockCurrent(tx, "author-terms");
      if (terms.version !== version)
        throw new ApiFailure(
          409,
          "TERMS_409",
          "Author terms have changed. Please review the current terms.",
        );
      await this.repo.grant(tx, p.userId, version, this.clock.now());
      return this.users.getAuthUser(p.userId, tx);
    });
  }
}
