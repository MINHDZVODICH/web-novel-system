import { Inject, Injectable, Optional } from "@nestjs/common";
import type { User } from "@prisma/client";
import {
  DatabaseService,
  type DbTx,
} from "../../core/database/database.service";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import type {
  AuthUser,
  Principal,
  PublicUser,
} from "../../shared/contracts/auth";
import type { AuthorCapabilities } from "../../shared/contracts/author-access";
import {
  MEDIA_STORAGE,
  type MediaStorage,
} from "../../core/storage/media-storage";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { customizationSchema } from "./users.dto";
@Injectable()
export class UsersService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Optional()
    @Inject(MEDIA_STORAGE)
    private readonly mediaStorage?: MediaStorage,
  ) {}
  async findProfileUser(tx: DbTx, username: string): Promise<User | null> {
    const key = username.trim().toLowerCase();
    const exact = await tx.user.findUnique({ where: { usernameKey: key } });
    if (exact || !/^g[0-9a-f]{15}$/.test(key)) return exact;

    const matches = await tx.user.findMany({
      where: { usernameKey: { startsWith: key }, cognitoSubject: { startsWith: "google:" } },
      take: 2,
    });
    const [match] = matches;
    return matches.length === 1 && /^g[0-9a-f]{20}$/.test(match.usernameKey) ? match : null;
  }

  async capabilities(tx: DbTx, user: User): Promise<AuthorCapabilities> {
    const grant = await tx.authorAccess.findUnique({
      where: { userId: user.id },
    });
    const restrictions = await tx.authorRestriction.findMany({
      where: {
        userId: user.id,
        scope: "author_write",
        revokedAt: null,
        OR: [
          { kind: "permanent" },
          { kind: "temporary", endsAt: { gt: this.clock.now() } },
        ],
      },
    });
    const restriction =
      restrictions.find((r) => r.kind === "permanent") ||
      restrictions.sort(
        (a, b) => (b.endsAt?.getTime() || 0) - (a.endsAt?.getTime() || 0),
      )[0];
    const canAuthor = grant?.state === "granted" || user.role === "admin";
    const allowed =
      canAuthor &&
      grant?.state === "granted" &&
      !restriction &&
      user.status === "active" &&
      user.identityState === "ready" &&
      user.credentialState === "ready";
    return {
      canAuthor,
      canCreateWork: Boolean(allowed),
      canEditWork: Boolean(allowed),
      authorRestriction: restriction
        ? {
            kind: restriction.kind as "temporary" | "permanent",
            endsAt: restriction.endsAt?.toISOString() || null,
          }
        : { kind: "none", endsAt: null },
    };
  }
  private async signMediaAsset(
    tx: DbTx,
    assetId: string | null | undefined,
  ): Promise<string | null> {
    if (!assetId || !this.mediaStorage) return null;
    const asset = await tx.mediaAsset.findUnique({ where: { id: assetId } });
    if (!asset || asset.state !== "ready" || !asset.verifiedObjectKey)
      return null;
    try {
      const expiresAt = new Date(this.clock.now().getTime() + 300000);
      return await this.mediaStorage.signAccess(
        asset.verifiedObjectKey,
        expiresAt,
      );
    } catch {
      return null;
    }
  }
  private async resolveProfileMediaUrls(
    tx: DbTx,
    user: User,
  ): Promise<{ avatarUrl: string | null; bannerUrl: string | null }> {
    const avatarId = user.avatarId;
    const bannerId = user.bannerId;
    const [avatarUrl, bannerUrl] = await Promise.all([
      this.signMediaAsset(tx, avatarId),
      this.signMediaAsset(tx, bannerId),
    ]);
    return { avatarUrl, bannerUrl };
  }
  async toPublicUser(
    user: User,
    options: { showStatistics?: boolean; tx?: DbTx } = {},
  ): Promise<PublicUser> {
    const tx = options.tx || this.db.client;
    const caps = await this.capabilities(tx, user);
    const media = await this.resolveProfileMediaUrls(tx, user);
    let statistics: PublicUser["statistics"] = {};
    if (options.showStatistics) {
      const [stats] = await tx.$queryRaw<
        Array<{ works: bigint; chapters: bigint }>
      >`
        SELECT
          COUNT(*) FILTER (WHERE visibility = 'public' AND status != 'draft' AND deleted_at IS NULL) AS works,
          COALESCE(SUM(published_chapter_count) FILTER (WHERE visibility = 'public' AND status != 'draft' AND deleted_at IS NULL), 0) AS chapters
        FROM works WHERE owner_id = ${user.id}::uuid
      `;
      statistics = {
        publishedWorks: Number(stats?.works ?? 0),
        publishedChapters: Number(stats?.chapters ?? 0),
      };
    }
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      penName: user.penName,
      bio: user.bio,
      avatarUrl: media.avatarUrl,
      bannerUrl: media.bannerUrl,
      canAuthor: caps.canAuthor,
      statistics,
    };
  }
  async getProfileStyle(userId: string, tx: DbTx = this.db.client): Promise<PublicUser["profileStyle"]> {
    const settings = await tx.userSettings.findUnique({
      where: { userId },
      select: { appearance: true },
    });
    const appearance = settings?.appearance;
    if (!appearance || typeof appearance !== "object" || Array.isArray(appearance)) return;
    const parsed = customizationSchema.safeParse(appearance.profile);
    return parsed.success ? parsed.data : undefined;
  }
  async getPublicAuthorByUsername(username: string): Promise<PublicUser> {
    const key = username.trim().toLowerCase();
    const user = await this.db.client.user.findUnique({
      where: { usernameKey: key },
    });
    if (!user || user.status !== "active")
      throw new ApiFailure(404, "AUTHOR_404", "Author not found.");
    const caps = await this.capabilities(this.db.client, user);
    if (!caps.canAuthor)
      throw new ApiFailure(404, "AUTHOR_404", "Author not found.");
    const [settings] = await this.db.client.$queryRaw<
      Array<{ privacy: { publicProfile?: boolean; showStatistics?: boolean } }>
    >`SELECT privacy FROM user_settings WHERE user_id = ${user.id}::uuid`;
    if (settings?.privacy?.publicProfile === false)
      throw new ApiFailure(404, "AUTHOR_404", "Author not found.");
    return this.toPublicUser(user, {
      showStatistics: settings?.privacy?.showStatistics !== false,
    });
  }
  async getAuthUser(id: string, tx: DbTx = this.db.client): Promise<AuthUser> {
    const user = await tx.user.findUnique({ where: { id } });
    if (!user)
      throw new ApiFailure(401, "AUTH_401", "Authentication is required.");
    const media = await this.resolveProfileMediaUrls(tx, user);
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      penName: user.penName,
      bio: user.bio,
      avatarUrl: media.avatarUrl,
      bannerUrl: media.bannerUrl,
      email: user.email,
      role: user.role as AuthUser["role"],
      status: user.status as AuthUser["status"],
      version: user.version,
      statistics: {},
      ...(await this.capabilities(tx, user)),
    };
  }
  async assertSession(tx: DbTx, p: Principal): Promise<User> {
    const user = await tx.user.findUnique({ where: { id: p.userId } });
    const family = await tx.refreshFamily.findUnique({
      where: { id: p.sessionId },
    });
    if (
      !user ||
      !family ||
      family.userId !== user.id ||
      family.revokedAt ||
      family.expiresAt <= this.clock.now() ||
      user.status !== "active" ||
      user.identityState !== "ready" ||
      user.credentialState !== "ready" ||
      p.credentialGeneration !== user.credentialGeneration ||
      family.credentialGeneration !== user.credentialGeneration
    )
      throw new ApiFailure(401, "AUTH_401", "Authentication is required.");
    return user;
  }
  async assertAdmin(p: Principal): Promise<User> {
    const user = await this.assertSession(this.db.client, p);
    if (user.role !== "admin")
      throw new ApiFailure(
        403,
        "ADMIN_403",
        "Administrator access is required.",
      );
    return user;
  }
}
