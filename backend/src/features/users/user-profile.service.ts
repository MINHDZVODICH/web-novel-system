import { Inject, Injectable } from "@nestjs/common";
import { DatabaseService, type DbTx } from "../../core/database/database.service";
import {
  AUTH_CREDENTIAL_ACTIONS,
  type AuthCredentialActions,
  type AuthUser,
  type Principal,
  type ProfilePatch,
} from "../../shared/contracts/auth";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { UsersService } from "./users.service";

@Injectable()
export class UserProfileService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(AUTH_CREDENTIAL_ACTIONS)
    private readonly credentials: AuthCredentialActions,
  ) {}

  private async assertOwnedReadyMedia(
    tx: DbTx,
    ownerId: string,
    assetId: string,
    purpose: "avatar" | "banner",
  ) {
    await tx.$queryRaw`SELECT id FROM media_assets WHERE id = ${assetId}::uuid FOR UPDATE`;
    const asset = await tx.mediaAsset.findUnique({ where: { id: assetId } });
    if (!asset || asset.ownerId !== ownerId || asset.purpose !== purpose) {
      throw new ApiFailure(404, "MEDIA_404", "Media asset not found.");
    }
    if (asset.state !== "ready" || !asset.verifiedObjectKey) {
      throw new ApiFailure(409, "MEDIA_409", "This media asset is not ready yet.");
    }
  }

  async updateProfile(p: Principal, input: ProfilePatch): Promise<AuthUser> {
    if (input.username !== undefined || input.email !== undefined) {
      await this.credentials.verifyCurrentPassword(
        p.userId,
        input.currentPassword || "",
      );
    }

    const now = this.clock.now();
    await this.db.transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${p.userId}::uuid FOR UPDATE`;
      const current = await this.users.assertSession(tx, p);
      if (current.version !== input.expectedVersion) {
        throw new ApiFailure(
          409,
          "VERSION_409",
          "Profile was modified by another request. Reload and try again.",
        );
      }

      if (input.avatarId) {
        await this.assertOwnedReadyMedia(tx, p.userId, input.avatarId, "avatar");
      }
      if (input.bannerId) {
        await this.assertOwnedReadyMedia(tx, p.userId, input.bannerId, "banner");
      }

      const nextUsername = input.username ?? current.username;
      const nextUsernameKey = nextUsername.toLowerCase();
      const nextEmail = input.email ?? current.email;
      const nextEmailKey = nextEmail.toLowerCase();
      if (
        nextUsernameKey !== current.usernameKey ||
        nextEmailKey !== current.emailKey
      ) {
        const conflict = await tx.user.findFirst({
          where: {
            id: { not: p.userId },
            OR: [{ usernameKey: nextUsernameKey }, { emailKey: nextEmailKey }],
          },
        });
        if (conflict)
          throw new ApiFailure(
            409,
            "ACCOUNT_409",
            "That username or email is already in use.",
          );
      }

      try {
        await tx.user.update({
          where: { id: p.userId },
          data: {
            username: nextUsername,
            usernameKey: nextUsernameKey,
            email: nextEmail,
            emailKey: nextEmailKey,
            displayName: input.displayName ?? current.displayName,
            penName:
              input.penName === undefined
                ? current.penName
                : input.penName || null,
            bio: input.bio ?? current.bio,
            version: { increment: 1 },
            updatedAt: now,
          },
        });
      } catch (error: any) {
        if (error?.code === "P2002") {
          throw new ApiFailure(
            409,
            "ACCOUNT_409",
            "That username or email is already in use.",
          );
        }
        throw error;
      }

      if (input.avatarId !== undefined) {
        await tx.$executeRaw`
          UPDATE users SET avatar_id = ${input.avatarId}::uuid WHERE id = ${p.userId}::uuid
        `;
      }
      if (input.bannerId !== undefined) {
        await tx.$executeRaw`
          UPDATE users SET banner_id = ${input.bannerId}::uuid WHERE id = ${p.userId}::uuid
        `;
      }
      if (nextUsernameKey !== current.usernameKey) {
        await tx.$executeRaw`
          UPDATE users SET username_changed_at = ${now} WHERE id = ${p.userId}::uuid
        `;
      }

      await tx.auditLog.create({
        data: {
          actorId: p.userId,
          action: "user.profile_updated",
          resourceType: "user",
          resourceId: p.userId,
          createdAt: now,
        },
      });
    });

    return this.users.getAuthUser(p.userId);
  }
}
