import { Inject, Injectable } from "@nestjs/common";
import { Prisma, type User } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";
import { DatabaseService, type DbTx } from "../../core/database/database.service";
import {
  AUTH_CREDENTIAL_ACTIONS,
  type AdminUser,
  type AuthCredentialActions,
  type Principal,
} from "../../shared/contracts/auth";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { lockReaderUsers } from "../../shared/policies/reader-user-locks";
import { UsersService } from "./users.service";

const isSuperAdmin = (user: User) =>
  user.role === "admin" && user.emailKey === "admin@local.com";
const directoryTarget = 500;

@Injectable()
export class AdminUsersService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(AUTH_CREDENTIAL_ACTIONS)
    private readonly credentials: AuthCredentialActions,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private async toAdminUser(
    user: User,
    tx: DbTx = this.db.client,
  ): Promise<AdminUser> {
    const [authUser, profileStyle] = await Promise.all([
      this.users.getAuthUser(user.id, tx),
      this.users.getProfileStyle(user.id),
    ]);
    return {
      ...authUser,
      createdAt: user.createdAt.toISOString(),
      isSuperAdmin: isSuperAdmin(user),
      profileStyle,
      reads: null,
      violations: null,
    };
  }

  async updateUserRole(
    p: Principal,
    targetId: string,
    input: { role: "member" | "admin"; expectedVersion: number },
  ): Promise<AdminUser> {
    return this.db.transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('admin-status-transition', 0))`;
      await lockReaderUsers(tx, [p.userId, targetId]);
      const actor = await this.users.assertSession(tx, p);
      if (!isSuperAdmin(actor))
        throw new ApiFailure(403, "ADMIN_403", "Only the Super Admin can assign roles.");

      const target = await tx.user.findUnique({ where: { id: targetId } });
      if (!target) throw new ApiFailure(404, "USER_404", "User not found.");
      if (target.version !== input.expectedVersion)
        throw new ApiFailure(409, "VERSION_409", "The user has changed. Reload and try again.");
      if (isSuperAdmin(target))
        throw new ApiFailure(400, "ADMIN_400", "The Super Admin role cannot be changed.");
      const { role } = input;
      if (target.role === role) return this.toAdminUser(target, tx);

      const now = this.clock.now();
      const next = await tx.user.update({
        where: { id: targetId },
        data: { role, version: { increment: 1 }, updatedAt: now },
      });
      await this.credentials.revokeAllSessions(tx, targetId);
      await tx.auditLog.create({
        data: {
          actorId: actor.id, action: "admin.user_role_changed", resourceType: "user",
          resourceId: targetId, metadata: { previousRole: target.role, role, version: next.version },
          createdAt: now,
        },
      });
      return this.toAdminUser(next, tx);
    });
  }

  async getUserByUsername(username: string): Promise<AdminUser> {
    const user = await this.users.findProfileUser(this.db.client, username);
    if (!user) throw new ApiFailure(404, "USER_404", "User not found.");
    return {
      ...await this.toAdminUser(user),
      sampleStatistics: user.profileSampleStatistics as AdminUser["sampleStatistics"],
      profileStyle: await this.users.getProfileStyle(user.id),
    };
  }

  async listUsers(query: {
    page: number;
    limit: number;
    q?: string;
    role?: "member" | "admin";
    status?: "active" | "locked";
  }) {
    const work = { deletedAt: null };
    const priority: Prisma.UserWhereInput = {
      OR: [
        { role: "admin" },
        { works: { some: work } },
        { authorProfile: { is: { workAuthors: { some: { role: "author", work } } } } },
        {
          OR: [
            { passwordCredential: { isNot: null } },
            { cognitoSubject: { not: null, startsWith: "google:" } },
          ],
          NOT: [
            { emailKey: { endsWith: "@author.novelverse.local" } },
            { emailKey: { endsWith: "@reader.novelverse.local" } },
            { emailKey: { endsWith: "@novelverse.invalid" } },
          ],
        },
      ],
    };
    const filters: Prisma.UserWhereInput = {
      ...(query.role ? { role: query.role } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.q
        ? {
            OR: [
              { displayName: { contains: query.q, mode: "insensitive" } },
              { username: { contains: query.q, mode: "insensitive" } },
              { email: { contains: query.q, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const skip = (query.page - 1) * query.limit;
    const [rows, total] = await this.db.client.$transaction(async (tx) => {
      const essentialCount = await tx.user.count({ where: priority });
      const extra = directoryTarget - essentialCount;
      const supplemental = extra > 0 ? await tx.user.findMany({
        where: { NOT: priority },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        select: { id: true },
        take: extra,
      }) : [];
      const where: Prisma.UserWhereInput = {
        AND: [filters, { OR: [priority, { id: { in: supplemental.map(user => user.id) } }] }],
      };
      return Promise.all([
        tx.user.findMany({
          where,
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          skip,
          take: query.limit,
        }),
        tx.user.count({ where }),
      ]);
    }, { isolationLevel: "RepeatableRead" });
    const items = await Promise.all(rows.map((u) => this.toAdminUser(u)));
    return {
      items,
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
      hasNext: skip + rows.length < total,
    };
  }

  async updateUserStatus(
    p: Principal,
    targetId: string,
    input: { status: "active" | "locked"; reason: string; expectedVersion: number },
  ): Promise<AdminUser> {
    if (p.userId === targetId && input.status === "locked") {
      throw new ApiFailure(
        400,
        "ADMIN_400",
        "You cannot lock your own account.",
      );
    }

    const updated = await this.db.transaction(async (tx) => {
      // Serialize admin status transitions so concurrent A->B / B->A locks cannot leave 0 active admins.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('admin-status-transition', 0))`;
      await lockReaderUsers(tx, [p.userId, targetId]);

      const actor = await this.users.assertSession(tx, p);
      if (actor.role !== "admin" || actor.status !== "active") {
        throw new ApiFailure(
          403,
          "ADMIN_403",
          "Administrator access is required.",
        );
      }

      const target = await tx.user.findUnique({ where: { id: targetId } });
      if (!target) throw new ApiFailure(404, "USER_404", "User not found.");
      if (isSuperAdmin(target) && input.status === "locked")
        throw new ApiFailure(400, "ADMIN_400", "The Super Admin account cannot be locked.");

      if (target.version !== input.expectedVersion) {
        throw new ApiFailure(
          409,
          "VERSION_409",
          `User version ${target.version} does not match expectedVersion ${input.expectedVersion}.`,
        );
      }

      if (target.role === "admin" && input.status === "locked") {
        const activeAdmins = await tx.user.count({
          where: { role: "admin", status: "active" },
        });
        if (activeAdmins <= 1) {
          throw new ApiFailure(
            400,
            "ADMIN_400",
            "Cannot lock the last active administrator.",
          );
        }
      }

      const now = this.clock.now();
      const next = await tx.user.update({
        where: { id: targetId },
        data: {
          status: input.status,
          version: { increment: 1 },
          updatedAt: now,
        },
      });

      if (input.status === "locked") {
        await this.credentials.revokeAllSessions(tx, targetId);
      }

      await tx.auditLog.create({
        data: {
          actorId: p.userId,
          action:
            input.status === "locked" ? "admin.user_locked" : "admin.user_unlocked",
          resourceType: "user",
          resourceId: targetId,
          metadata: { reason: input.reason, version: next.version },
          createdAt: now,
        },
      });

      await tx.$executeRaw`
        INSERT INTO outbox_events (id, type, aggregate_id, aggregate_version, payload, available_at, created_at)
        VALUES (
          ${randomUUID()}::uuid,
          'admin.user_status_changed',
          ${targetId}::uuid,
          ${next.version},
          ${JSON.stringify({
            userId: targetId,
            status: input.status,
            reason: input.reason,
            actorId: p.userId,
          })}::jsonb,
          ${now},
          ${now}
        )
      `;

      return this.toAdminUser(next, tx);
    });

    return updated;
  }

  private async enqueueCleanupObject(
    tx: DbTx,
    kind: "media" | "archive",
    key: string,
    versionId: string | null,
    scan: boolean,
    now: Date,
  ) {
    const identity = createHash("sha256")
      .update(JSON.stringify([kind, key, versionId, scan]))
      .digest("hex");
    await tx.workObjectCleanupJob.upsert({
      where: { identity },
      create: {
        identity,
        kind,
        key,
        versionId,
        scan,
        nextAttemptAt: scan ? new Date(now.getTime() + 300000) : now,
        createdAt: now,
      },
      update: {},
    });
  }

  private async purgeDeletableMediaAssets(
    tx: DbTx,
    candidateIds: string[],
    now: Date,
  ) {
    if (!candidateIds.length) return;
    const assets = await tx.mediaAsset.findMany({
      where: { id: { in: candidateIds } },
      orderBy: { id: "asc" },
    });
    const deletableIds: string[] = [];
    for (const candidate of assets) {
      await tx.$queryRaw`SELECT id FROM media_assets WHERE id=${candidate.id}::uuid FOR UPDATE`;
      const asset = await tx.mediaAsset.findUnique({ where: { id: candidate.id } });
      if (!asset) continue;
      const [coverRefs, mediaRefs, slotRefs, assetRefs, importRefs] = await Promise.all([
        tx.work.count({ where: { coverId: asset.id } }),
        tx.mediaReference.count({ where: { assetId: asset.id } }),
        tx.chapterPageSlot.count({ where: { assetId: asset.id } }),
        tx.chapterAssetReference.count({ where: { assetId: asset.id } }),
        tx.importAssetReference.count({ where: { assetId: asset.id } }),
      ]);
      if (coverRefs + mediaRefs + slotRefs + assetRefs + importRefs > 0) continue;

      if (asset.sourceVersionId) {
        await this.enqueueCleanupObject(tx, "media", asset.sourceKey, asset.sourceVersionId, false, now);
      }
      if (asset.verifiedObjectKey) {
        await this.enqueueCleanupObject(tx, "media", asset.verifiedObjectKey, null, false, now);
      }
      for (const discarded of await tx.mediaDiscardedVersion.findMany({
        where: { assetId: asset.id },
      })) {
        await this.enqueueCleanupObject(tx, "media", discarded.sourceKey, discarded.sourceVersionId, false, now);
        if (discarded.verifiedObjectKey) {
          await this.enqueueCleanupObject(tx, "media", discarded.verifiedObjectKey, null, false, now);
        }
      }
      await this.enqueueCleanupObject(tx, "media", asset.sourceKey, null, true, now);
      deletableIds.push(asset.id);
    }
    if (!deletableIds.length) return;
    await tx.mediaReceipt.deleteMany({ where: { assetId: { in: deletableIds } } });
    await tx.mediaDiscardedVersion.deleteMany({ where: { assetId: { in: deletableIds } } });
    await tx.mediaAsset.deleteMany({ where: { id: { in: deletableIds } } });
  }

  async deleteUser(
    p: Principal,
    targetId: string,
    expectedVersion?: number,
  ): Promise<{ id: string; deleted: true }> {
    if (p.userId === targetId) {
      throw new ApiFailure(400, "ADMIN_400", "You cannot delete your own account.");
    }

    return this.db.transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('admin-status-transition', 0))`;
      await lockReaderUsers(tx, [p.userId, targetId]);

      const actor = await this.users.assertSession(tx, p);
      if (actor.role !== "admin" || actor.status !== "active") {
        throw new ApiFailure(403, "ADMIN_403", "Administrator access is required.");
      }

      const target = await tx.user.findUnique({ where: { id: targetId } });
      if (!target) {
        throw new ApiFailure(404, "USER_404", "User not found.");
      }
      if (isSuperAdmin(target)) {
        throw new ApiFailure(400, "ADMIN_400", "The Super Admin account cannot be deleted.");
      }
      if (target.role === "admin" && !isSuperAdmin(actor)) {
        throw new ApiFailure(
          403,
          "ADMIN_403",
          "Only admin@local.com can delete administrator accounts.",
        );
      }
      if (expectedVersion !== undefined && target.version !== expectedVersion) {
        throw new ApiFailure(
          409,
          "VERSION_409",
          `User version ${target.version} does not match expectedVersion ${expectedVersion}.`,
        );
      }
      if (target.role === "admin" && target.status === "active") {
        const activeAdmins = await tx.user.count({
          where: { role: "admin", status: "active" },
        });
        if (activeAdmins <= 1) {
          throw new ApiFailure(
            400,
            "ADMIN_400",
            "Cannot delete the last active administrator.",
          );
        }
      }

      const now = this.clock.now();

      // 1. Revoke/remove refresh tokens & families (RESTRICT FKs)
      await tx.refreshToken.deleteMany({ where: { family: { userId: targetId } } });
      await tx.refreshFamily.deleteMany({ where: { userId: targetId } });

      // 2. Clean up owned works, chapters, imports, schedules, and receipts before purging user/assets
      const ownedWorks = await tx.work.findMany({
        where: { ownerId: targetId },
        select: { id: true, coverId: true },
        orderBy: { id: "asc" },
      });
      const workIds = ownedWorks.map((w) => w.id);
      const coverIds = ownedWorks.map((w) => w.coverId);

      let chapterIds: string[] = [];
      let workPageAssetIds: string[] = [];
      if (workIds.length > 0) {
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM works WHERE id IN (${Prisma.join(workIds.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`,
        );
        const chapters = await tx.$queryRaw<{ id: string }[]>(
          Prisma.sql`SELECT id FROM chapters WHERE work_id IN (${Prisma.join(workIds.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`,
        );
        chapterIds = chapters.map((c) => c.id);
        workPageAssetIds = (
          await tx.mediaAsset.findMany({
            where: { workId: { in: workIds } },
            select: { id: true },
          })
        ).map((a) => a.id);
      }

      if (chapterIds.length > 0) {
        await tx.chapterSchedule.deleteMany({
          where: { OR: [{ actorId: targetId }, { chapterId: { in: chapterIds } }] },
        });
      } else {
        await tx.chapterSchedule.deleteMany({ where: { actorId: targetId } });
      }

      const importWhere =
        workIds.length > 0
          ? { OR: [{ ownerId: targetId }, { workId: { in: workIds } }] }
          : { ownerId: targetId };
      const imports = await tx.chapterImport.findMany({
        where: importWhere,
        select: { id: true, sourceKey: true, sourceVersionId: true },
      });
      for (const imp of imports) {
        if (imp.sourceVersionId) {
          await this.enqueueCleanupObject(tx, "archive", imp.sourceKey, imp.sourceVersionId, false, now);
        }
        await this.enqueueCleanupObject(tx, "archive", imp.sourceKey, null, true, now);
      }
      if (imports.length > 0) {
        await tx.importAssetReference.deleteMany({
          where: { importId: { in: imports.map((i) => i.id) } },
        });
        await tx.chapterImport.deleteMany({
          where: { id: { in: imports.map((i) => i.id) } },
        });
      }

      if (workIds.length > 0) {
        await tx.chapterTitleClaim.deleteMany({ where: { workId: { in: workIds } } });
      }
      await tx.chapterCommandReceipt.deleteMany({
        where: workIds.length > 0 ? { OR: [{ actorId: targetId }, { workId: { in: workIds } }] } : { actorId: targetId },
      });
      await tx.createReceipt.deleteMany({
        where: workIds.length > 0 ? { OR: [{ actorId: targetId }, { workId: { in: workIds } }] } : { actorId: targetId },
      });
      if (chapterIds.length > 0) {
        await tx.chapterRevision.deleteMany({ where: { chapterId: { in: chapterIds } } });
        await tx.chapter.deleteMany({ where: { id: { in: chapterIds } } });
      }
      if (workIds.length > 0) {
        await tx.workTaxonomy.deleteMany({ where: { workId: { in: workIds } } });
        await tx.mediaReference.deleteMany({ where: { workId: { in: workIds } } });
      }

      // Page assets reference works(id), so purge them before deleting works
      await this.purgeDeletableMediaAssets(tx, workPageAssetIds, now);

      if (workIds.length > 0) {
        await tx.work.deleteMany({ where: { id: { in: workIds } } });
      }

      // 3. Purge covers, avatars, banners, and user-owned media assets now that works are removed
      const userOwnedAssetIds = (
        await tx.mediaAsset.findMany({
          where: { ownerId: targetId },
          select: { id: true },
        })
      ).map((a) => a.id);
      const remainingCandidateAssets = [...new Set([...coverIds, ...userOwnedAssetIds])];
      await this.purgeDeletableMediaAssets(tx, remainingCandidateAssets, now);

      // 4. Delete direct non-cascading user relations
      await tx.credentialOperation.deleteMany({ where: { userId: targetId } });
      await tx.authorAccess.deleteMany({ where: { userId: targetId } });
      await tx.authorRestriction.deleteMany({ where: { userId: targetId } });
      await tx.authorAcceptance.deleteMany({ where: { userId: targetId } });
      await tx.statusWarningPreference.deleteMany({ where: { userId: targetId } });

      const authorProfile = await tx.author.findUnique({
        where: { userId: targetId },
        select: { id: true, _count: { select: { workAuthors: true } } },
      });
      if (authorProfile && authorProfile._count.workAuthors === 0) {
        await tx.author.delete({ where: { id: authorProfile.id } });
      }

      // 5. Delete the user record itself (remaining cascading relations cascade automatically)
      await tx.user.delete({ where: { id: targetId } });

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "admin.user_deleted",
          resourceType: "user",
          resourceId: targetId,
          metadata: {
            username: target.username,
            email: target.email,
            role: target.role,
            deletedWorksCount: workIds.length,
          },
          createdAt: now,
        },
      });

      return { id: target.id, deleted: true };
    });
  }
}
