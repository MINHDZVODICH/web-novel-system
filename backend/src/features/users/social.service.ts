import { Inject, Injectable } from "@nestjs/common";
import { DatabaseService, type DbTx } from "../../core/database/database.service";
import type { Principal, PublicUser } from "../../shared/contracts/auth";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { lockReaderUsers } from "../../shared/policies/reader-user-locks";
import { UsersService } from "./users.service";

const notFound = () => new ApiFailure(404, "USER_404", "User not found.");

@Injectable()
export class SocialService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private async hasBlockRelation(
    tx: DbTx,
    userA: string,
    userB: string,
  ): Promise<boolean> {
    const rows = await tx.$queryRaw<Array<{ hit: number }>>`
      SELECT 1 AS hit FROM user_blocks
      WHERE (blocker_id = ${userA}::uuid AND blocked_id = ${userB}::uuid)
         OR (blocker_id = ${userB}::uuid AND blocked_id = ${userA}::uuid)
      LIMIT 1
    `;
    return rows.length > 0;
  }

  private async getPrivacy(
    tx: DbTx,
    userId: string,
  ): Promise<{ publicProfile: boolean; showStatistics: boolean }> {
    const [row] = await tx.$queryRaw<
      Array<{ privacy: { publicProfile?: boolean; showStatistics?: boolean } }>
    >`SELECT privacy FROM user_settings WHERE user_id = ${userId}::uuid`;
    return {
      publicProfile: row?.privacy?.publicProfile !== false,
      showStatistics: row?.privacy?.showStatistics !== false,
    };
  }

  private async assertTargetVisible(
    tx: DbTx,
    targetId: string,
    callerId?: string,
  ) {
    const target = await tx.user.findUnique({ where: { id: targetId } });
    if (!target || target.status === "locked") throw notFound();
    const isOwner = Boolean(callerId && callerId === target.id);
    if (callerId && !isOwner && (await this.hasBlockRelation(tx, callerId, target.id))) {
      throw notFound();
    }
    const privacy = await this.getPrivacy(tx, target.id);
    if (!isOwner && !privacy.publicProfile) throw notFound();
    return { target, isOwner, privacy };
  }

  async getPublicProfile(
    username: string,
    callerId?: string,
  ): Promise<PublicUser> {
    return this.db.transaction(async (tx) => {
      const target = await this.users.findProfileUser(tx, username);
      if (!target || target.status === "locked") throw notFound();
      const isOwner = Boolean(callerId && callerId === target.id);
      if (callerId && !isOwner && (await this.hasBlockRelation(tx, callerId, target.id))) {
        throw notFound();
      }
      const privacy = await this.getPrivacy(tx, target.id);
      if (!isOwner && !privacy.publicProfile) throw notFound();
      const profile = await this.users.toPublicUser(target, {
        showStatistics: isOwner || privacy.showStatistics,
        tx,
      });
      return {
        ...profile,
        createdAt: target.createdAt.toISOString(),
        profileStyle: await this.users.getProfileStyle(target.id, tx),
        ...(isOwner || privacy.showStatistics
          ? { sampleStatistics: target.profileSampleStatistics as PublicUser["sampleStatistics"] }
          : {}),
      };
    });
  }

  private async mapUserIds(tx: DbTx, ids: string[]): Promise<PublicUser[]> {
    if (!ids.length) return [];
    const rows = await tx.user.findMany({ where: { id: { in: ids } } });
    const byId = new Map(rows.map((u) => [u.id, u]));
    const out: PublicUser[] = [];
    for (const id of ids) {
      const user = byId.get(id);
      if (user) {
        const privacy = await this.getPrivacy(tx, user.id);
        out.push(
          await this.users.toPublicUser(user, {
            showStatistics: privacy.showStatistics,
            tx,
          }),
        );
      }
    }
    return out;
  }

  private async lockUserPair(tx: DbTx, userA: string, userB: string) {
    const pairKey = ["social-pair", ...[userA, userB].sort()].join(":");
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${pairKey}, 0))`;
  }

  async listFollowers(
    targetId: string,
    page: number,
    limit: number,
    callerId?: string,
  ) {
    return this.db.transaction(async (tx) => {
      await this.assertTargetVisible(tx, targetId, callerId);
      const offset = (page - 1) * limit;
      const callerUuid = callerId || null;
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT u.id FROM user_follows f
        JOIN users u ON u.id = f.follower_id
        LEFT JOIN user_settings us ON us.user_id = u.id
        WHERE f.followed_id = ${targetId}::uuid AND u.status = 'active'
          AND (
            (${callerUuid}::uuid IS NOT NULL AND u.id = ${callerUuid}::uuid)
            OR (us.privacy->>'publicProfile' IS NULL OR (us.privacy->>'publicProfile')::boolean = true)
          )
          AND (
            ${callerUuid}::uuid IS NULL OR NOT EXISTS (
              SELECT 1 FROM user_blocks ub
              WHERE (ub.blocker_id = ${callerUuid}::uuid AND ub.blocked_id = u.id)
                 OR (ub.blocker_id = u.id AND ub.blocked_id = ${callerUuid}::uuid)
            )
          )
        ORDER BY f.created_at DESC, u.id ASC
        LIMIT ${limit} OFFSET ${offset}
      `;
      const [cnt] = await tx.$queryRaw<Array<{ total: bigint }>>`
        SELECT COUNT(*) AS total FROM user_follows f
        JOIN users u ON u.id = f.follower_id
        LEFT JOIN user_settings us ON us.user_id = u.id
        WHERE f.followed_id = ${targetId}::uuid AND u.status = 'active'
          AND (
            (${callerUuid}::uuid IS NOT NULL AND u.id = ${callerUuid}::uuid)
            OR (us.privacy->>'publicProfile' IS NULL OR (us.privacy->>'publicProfile')::boolean = true)
          )
          AND (
            ${callerUuid}::uuid IS NULL OR NOT EXISTS (
              SELECT 1 FROM user_blocks ub
              WHERE (ub.blocker_id = ${callerUuid}::uuid AND ub.blocked_id = u.id)
                 OR (ub.blocker_id = u.id AND ub.blocked_id = ${callerUuid}::uuid)
            )
          )
      `;
      const total = Number(cnt?.total ?? 0);
      return {
        items: await this.mapUserIds(tx, rows.map((r) => r.id)),
        page,
        limit,
        total,
        hasNext: offset + rows.length < total,
      };
    });
  }

  async listFollowing(
    targetId: string,
    page: number,
    limit: number,
    callerId?: string,
  ) {
    return this.db.transaction(async (tx) => {
      await this.assertTargetVisible(tx, targetId, callerId);
      const offset = (page - 1) * limit;
      const callerUuid = callerId || null;
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT u.id FROM user_follows f
        JOIN users u ON u.id = f.followed_id
        LEFT JOIN user_settings us ON us.user_id = u.id
        WHERE f.follower_id = ${targetId}::uuid AND u.status = 'active'
          AND (
            (${callerUuid}::uuid IS NOT NULL AND u.id = ${callerUuid}::uuid)
            OR (us.privacy->>'publicProfile' IS NULL OR (us.privacy->>'publicProfile')::boolean = true)
          )
          AND (
            ${callerUuid}::uuid IS NULL OR NOT EXISTS (
              SELECT 1 FROM user_blocks ub
              WHERE (ub.blocker_id = ${callerUuid}::uuid AND ub.blocked_id = u.id)
                 OR (ub.blocker_id = u.id AND ub.blocked_id = ${callerUuid}::uuid)
            )
          )
        ORDER BY f.created_at DESC, u.id ASC
        LIMIT ${limit} OFFSET ${offset}
      `;
      const [cnt] = await tx.$queryRaw<Array<{ total: bigint }>>`
        SELECT COUNT(*) AS total FROM user_follows f
        JOIN users u ON u.id = f.followed_id
        LEFT JOIN user_settings us ON us.user_id = u.id
        WHERE f.follower_id = ${targetId}::uuid AND u.status = 'active'
          AND (
            (${callerUuid}::uuid IS NOT NULL AND u.id = ${callerUuid}::uuid)
            OR (us.privacy->>'publicProfile' IS NULL OR (us.privacy->>'publicProfile')::boolean = true)
          )
          AND (
            ${callerUuid}::uuid IS NULL OR NOT EXISTS (
              SELECT 1 FROM user_blocks ub
              WHERE (ub.blocker_id = ${callerUuid}::uuid AND ub.blocked_id = u.id)
                 OR (ub.blocker_id = u.id AND ub.blocked_id = ${callerUuid}::uuid)
            )
          )
      `;
      const total = Number(cnt?.total ?? 0);
      return {
        items: await this.mapUserIds(tx, rows.map((r) => r.id)),
        page,
        limit,
        total,
        hasNext: offset + rows.length < total,
      };
    });
  }

  async listMyFollows(p: Principal, page: number, limit: number) {
    return this.db.transaction(async (tx) => {
      await this.users.assertSession(tx, p);
      const offset = (page - 1) * limit;
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT u.id FROM user_follows f
        JOIN users u ON u.id = f.followed_id
        WHERE f.follower_id = ${p.userId}::uuid AND u.status = 'active'
        ORDER BY f.created_at DESC, u.id ASC
        LIMIT ${limit} OFFSET ${offset}
      `;
      const [cnt] = await tx.$queryRaw<Array<{ total: bigint }>>`
        SELECT COUNT(*) AS total FROM user_follows f
        JOIN users u ON u.id = f.followed_id
        WHERE f.follower_id = ${p.userId}::uuid AND u.status = 'active'
      `;
      const total = Number(cnt?.total ?? 0);
      return {
        items: await this.mapUserIds(tx, rows.map((r) => r.id)),
        page,
        limit,
        total,
        hasNext: offset + rows.length < total,
      };
    });
  }

  async followUser(p: Principal, targetId: string): Promise<void> {
    if (p.userId === targetId)
      throw new ApiFailure(400, "VALIDATION_400", "You cannot follow yourself.");
    await this.db.transaction(async (tx) => {
      await this.lockUserPair(tx, p.userId, targetId);
      await lockReaderUsers(tx, [p.userId, targetId]);
      await this.users.assertSession(tx, p);
      await this.assertTargetVisible(tx, targetId, p.userId);
      const now = this.clock.now();
      await tx.$executeRaw`
        INSERT INTO user_follows (follower_id, followed_id, created_at)
        VALUES (${p.userId}::uuid, ${targetId}::uuid, ${now})
        ON CONFLICT (follower_id, followed_id) DO NOTHING
      `;
    });
  }

  async unfollowUser(p: Principal, targetId: string): Promise<void> {
    if (p.userId === targetId)
      throw new ApiFailure(400, "VALIDATION_400", "You cannot unfollow yourself.");
    await this.db.transaction(async (tx) => {
      await this.lockUserPair(tx, p.userId, targetId);
      await lockReaderUsers(tx, [p.userId, targetId]);
      await this.users.assertSession(tx, p);
      await tx.$executeRaw`
        DELETE FROM user_follows
        WHERE follower_id = ${p.userId}::uuid AND followed_id = ${targetId}::uuid
      `;
    });
  }

  async listMyBlocks(p: Principal, page: number, limit: number) {
    return this.db.transaction(async (tx) => {
      await this.users.assertSession(tx, p);
      const offset = (page - 1) * limit;
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT u.id FROM user_blocks b
        JOIN users u ON u.id = b.blocked_id
        WHERE b.blocker_id = ${p.userId}::uuid
        ORDER BY b.created_at DESC, u.id ASC
        LIMIT ${limit} OFFSET ${offset}
      `;
      const [cnt] = await tx.$queryRaw<Array<{ total: bigint }>>`
        SELECT COUNT(*) AS total FROM user_blocks WHERE blocker_id = ${p.userId}::uuid
      `;
      const total = Number(cnt?.total ?? 0);
      return {
        items: await this.mapUserIds(tx, rows.map((r) => r.id)),
        page,
        limit,
        total,
        hasNext: offset + rows.length < total,
      };
    });
  }

  async blockUser(p: Principal, targetId: string): Promise<void> {
    if (p.userId === targetId)
      throw new ApiFailure(400, "VALIDATION_400", "You cannot block yourself.");
    await this.db.transaction(async (tx) => {
      await this.lockUserPair(tx, p.userId, targetId);
      await lockReaderUsers(tx, [p.userId, targetId]);
      await this.users.assertSession(tx, p);
      const target = await tx.user.findUnique({ where: { id: targetId } });
      if (!target) throw notFound();
      const now = this.clock.now();
      await tx.$executeRaw`
        INSERT INTO user_blocks (blocker_id, blocked_id, created_at)
        VALUES (${p.userId}::uuid, ${targetId}::uuid, ${now})
        ON CONFLICT (blocker_id, blocked_id) DO NOTHING
      `;
      await tx.$executeRaw`
        DELETE FROM user_follows
        WHERE (follower_id = ${p.userId}::uuid AND followed_id = ${targetId}::uuid)
           OR (follower_id = ${targetId}::uuid AND followed_id = ${p.userId}::uuid)
      `;
    });
  }

  async unblockUser(p: Principal, targetId: string): Promise<void> {
    if (p.userId === targetId)
      throw new ApiFailure(400, "VALIDATION_400", "You cannot unblock yourself.");
    await this.db.transaction(async (tx) => {
      await this.lockUserPair(tx, p.userId, targetId);
      await lockReaderUsers(tx, [p.userId, targetId]);
      await this.users.assertSession(tx, p);
      await tx.$executeRaw`
        DELETE FROM user_blocks
        WHERE blocker_id = ${p.userId}::uuid AND blocked_id = ${targetId}::uuid
      `;
    });
  }
}
