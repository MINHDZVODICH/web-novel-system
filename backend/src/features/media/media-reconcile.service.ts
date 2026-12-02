import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { MediaRepository } from "./media.repository";
import {
  MEDIA_RECONCILIATION,
  type MediaReconciliation,
} from "../../core/storage/media-storage";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
@Injectable()
export class MediaReconcileService {
  constructor(
    @Inject(MediaRepository) private readonly repo: MediaRepository,
    @Inject(MEDIA_RECONCILIATION) private readonly storage: MediaReconciliation,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}
  async sweep(limit: number) {
    const now = this.clock.now(),
      holder = randomUUID(),
      until = new Date(now.getTime() + 60000);
    const leases = await this.repo.db.client.$queryRaw<
      { name: string }[]
    >`INSERT INTO job_leases (name,holder,expires_at) VALUES ('media-reconcile',${holder},${until}) ON CONFLICT(name) DO UPDATE SET holder=${holder},expires_at=${until} WHERE job_leases.expires_at<=${now} RETURNING name`;
    if (!leases.length) return;
    const cutoff = new Date(now.getTime() - 300000);
    const pending = await this.repo.db.client.mediaAsset.findMany({
      where: {
        state: "pending",
        purpose: { not: "chapter_page" },
        sourceKey: { not: { startsWith: "local:" } },
        createdAt: { lte: cutoff },
        OR: [{ reconciledAt: null }, { reconciledAt: { lte: cutoff } }],
      },
      orderBy: { createdAt: "asc" },
      take: Math.min(100, Math.max(1, Math.trunc(limit) || 1)),
    });
    for (const a of pending) {
      if (this.clock.now() >= until) break;
      if (a.sourceKey.startsWith("local:")) continue;
      try {
        const versions = await this.storage.listSourceVersions(a.sourceKey);
        for (const v of versions)
          await this.storage.requeueVerification(a.sourceKey, v);
        await this.repo.db.client.mediaAsset.updateMany({
          where: { id: a.id, state: "pending" },
          data: { reconciledAt: now },
        });
      } catch {
        /* Leave pending and retry. No HEAD/latest substitution or false success. */
      }
    }
  }
}
