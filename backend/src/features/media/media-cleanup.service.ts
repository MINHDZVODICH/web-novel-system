import { Inject, Injectable } from "@nestjs/common";
import { MediaRepository } from "./media.repository";
import {
  MEDIA_STORAGE,
  type MediaStorage,
} from "../../core/storage/media-storage";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
@Injectable()
export class MediaCleanupService {
  constructor(
    @Inject(MediaRepository) private readonly repo: MediaRepository,
    @Inject(MEDIA_STORAGE) private readonly storage: MediaStorage,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}
  async sweep(limit: number) {
    await this.pruneReferences();
    const now = this.clock.now(),
      cutoff = new Date(now.getTime() - 86400000),
      lease = new Date(now.getTime() + 120000);
    const bounded = Math.min(100, Math.max(1, Math.trunc(limit) || 1));
    const claimed = await this.repo.db.transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        { id: string }[]
      >`SELECT a.id FROM media_assets a WHERE a.created_at <= ${cutoff} AND (a.state IN ('ready','rejected') OR (a.state='pending_delete' AND a.delete_lease_until <= ${now})) AND NOT EXISTS (SELECT 1 FROM media_references r WHERE r.asset_id=a.id) AND NOT EXISTS (SELECT 1 FROM chapter_asset_references r WHERE r.asset_id=a.id) AND NOT EXISTS (SELECT 1 FROM import_asset_references r WHERE r.asset_id=a.id) AND NOT EXISTS (SELECT 1 FROM users u WHERE u.avatar_id=a.id OR u.banner_id=a.id) ORDER BY a.created_at,a.id LIMIT ${bounded} FOR UPDATE OF a SKIP LOCKED`;
      const assets = [];
      for (const row of rows) {
        if (
          (await tx.mediaReference.count({ where: { assetId: row.id } })) ||
          (await tx.chapterAssetReference.count({
            where: { assetId: row.id },
          })) ||
          (await tx.importAssetReference.count({
            where: { assetId: row.id },
          })) ||
          (await tx.user.count({
            where: { OR: [{ avatarId: row.id }, { bannerId: row.id }] },
          }))
        )
          continue;
        assets.push(
          await tx.mediaAsset.update({
            where: { id: row.id },
            data: { state: "pending_delete", deleteLeaseUntil: lease },
          }),
        );
      }
      return assets;
    });
    let deleted = 0;
    for (const a of claimed) {
      try {
        if (a.verifiedObjectKey)
          await this.storage.deleteVersion(a.verifiedObjectKey);
        if (a.sourceVersionId)
          await this.storage.deleteVersion(a.sourceKey, a.sourceVersionId);
        const result = await this.repo.db.client.mediaAsset.updateMany({
          where: {
            id: a.id,
            state: "pending_delete",
            deleteLeaseUntil: lease,
            references: { none: {} },
          },
          data: { state: "deleted", deleteLeaseUntil: null },
        });
        deleted += result.count;
      } catch {
        /* Keep the claim for bounded retry; no new references are permitted. */
      }
    }
    const discarded = await this.sweepDiscarded(bounded, now, cutoff, lease);
    return { claimed: claimed.length, deleted, discarded };
  }
  private async pruneReferences() {
    const now = this.clock.now(),
      cutoff = new Date(now.getTime() - 2592000000);
    await this.repo.db.transaction(async (tx) => {
      const expired = await tx.$queryRaw<
        { id: string }[]
      >`SELECT i.id FROM chapter_imports i WHERE i.expires_at<=${now} AND (i.lease_until IS NULL OR i.lease_until<=${now}) AND EXISTS(SELECT 1 FROM import_asset_references r WHERE r.import_id=i.id) ORDER BY i.expires_at,i.id LIMIT 100 FOR UPDATE OF i SKIP LOCKED`;
      if (expired.length)
        await tx.importAssetReference.deleteMany({
          where: { importId: { in: expired.map((i) => i.id) } },
        });
      await tx.chapterSchedule.deleteMany({
        where: {
          state: { in: ["done", "cancelled"] },
          createdAt: { lt: cutoff },
        },
      });
      const stale = await tx.$queryRaw<
        { id: string }[]
      >`SELECT r.id FROM chapter_revisions r WHERE r.created_at<${cutoff} AND NOT EXISTS(SELECT 1 FROM chapters c WHERE c.draft_revision_id=r.id OR c.published_revision_id=r.id OR c.scheduled_revision_id=r.id) AND NOT EXISTS(SELECT 1 FROM chapter_schedules s WHERE s.revision_id=r.id) ORDER BY r.created_at,r.id LIMIT 100 FOR UPDATE OF r SKIP LOCKED`;
      if (stale.length)
        await tx.chapterRevision.deleteMany({
          where: { id: { in: stale.map((r) => r.id) } },
        });
      await tx.chapterCommandReceipt.deleteMany({
        where: { retainUntil: { lte: now } },
      });
    });
  }
  private async sweepDiscarded(
    limit: number,
    now: Date,
    cutoff: Date,
    lease: Date,
  ) {
    const claimed = await this.repo.db.transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        { asset_id: string; source_version_id: string }[]
      >`
        SELECT d.asset_id,d.source_version_id FROM media_discarded_versions d
        JOIN media_assets a ON a.id=d.asset_id
        WHERE d.deleted_at IS NULL AND d.created_at <= ${cutoff}
        AND (d.delete_lease_until IS NULL OR d.delete_lease_until <= ${now})
        AND NOT (a.state='ready' AND a.source_version_id=d.source_version_id)
        ORDER BY d.created_at,d.asset_id,d.source_version_id LIMIT ${limit}
        FOR UPDATE OF a,d SKIP LOCKED`;
      const claims = [];
      for (const r of rows)
        claims.push(
          await tx.mediaDiscardedVersion.update({
            where: {
              assetId_sourceVersionId: {
                assetId: r.asset_id,
                sourceVersionId: r.source_version_id,
              },
            },
            data: { deleteLeaseUntil: lease },
          }),
        );
      return claims;
    });
    let deleted = 0;
    for (const r of claimed) {
      try {
        if (r.verifiedObjectKey)
          await this.storage.deleteVersion(r.verifiedObjectKey);
        await this.storage.deleteVersion(r.sourceKey, r.sourceVersionId);
        const result =
          await this.repo.db.client.mediaDiscardedVersion.updateMany({
            where: {
              assetId: r.assetId,
              sourceVersionId: r.sourceVersionId,
              deleteLeaseUntil: lease,
            },
            data: { deletedAt: now, deleteLeaseUntil: null },
          });
        deleted += result.count;
      } catch {
        /* Retain exact keys and lease for retry. Never touch the selected version. */
      }
    }
    return { claimed: claimed.length, deleted };
  }
}
