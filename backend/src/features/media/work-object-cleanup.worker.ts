import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DatabaseService } from "../../core/database/database.service";
import {
  MEDIA_STORAGE,
  MEDIA_RECONCILIATION,
  type MediaStorage,
  type MediaReconciliation,
} from "../../core/storage/media-storage";
import {
  ARCHIVE_STORAGE,
  type ArchiveStorage,
} from "../../core/storage/archive-storage";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { RetiredMediaService } from "./retired-media.service";
@Injectable()
export class WorkObjectCleanupWorker {
  constructor(
    @Inject(DatabaseService) readonly db: DatabaseService,
    @Inject(MEDIA_STORAGE) readonly media: MediaStorage,
    @Inject(MEDIA_RECONCILIATION) readonly reconcile: MediaReconciliation,
    @Inject(ARCHIVE_STORAGE) readonly archives: ArchiveStorage,
    @Inject(CLOCK) readonly clock: Clock,
    @Inject(RetiredMediaService) readonly retired: RetiredMediaService,
  ) {}
  async runOnce({ limit = 100 }: { limit?: number } = {}) {
    const n = Math.min(100, Math.max(1, Math.trunc(limit) || 1)),
      holder = randomUUID(),
      now = this.clock.now();
    const jobs = await this.db.transaction(async (tx) => {
      const ids = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM work_object_cleanup_jobs WHERE state IN ('queued','retry') AND next_attempt_at<=${now} AND (lease_until IS NULL OR lease_until<=${now}) ORDER BY next_attempt_at,id LIMIT ${n} FOR UPDATE SKIP LOCKED`;
      const claimed = [];
      for (const { id } of ids)
        claimed.push(
          await tx.workObjectCleanupJob.update({
            where: { id },
            data: {
              holder,
              leaseUntil: new Date(now.getTime() + 120000),
              fence: { increment: 1 },
            },
          }),
        );
      return claimed;
    });
    const result = { done: 0, retry: 0 };
    for (const job of jobs) {
      const where = {
        id: job.id,
        holder,
        fence: job.fence,
        state: { in: ["queued", "retry"] },
      };
      try {
        if (job.scan) {
          const versions =
            job.kind === "media"
              ? await this.reconcile.listSourceVersions(job.key)
              : (await this.archives.listSourceVersions(job.key)).map(
                  (v) => v.versionId,
                );
          await this.db.transaction(async (tx) => {
            for (const v of versions)
              await this.retired.enqueue(
                tx,
                job.kind as "media" | "archive",
                job.key,
                v,
                false,
                this.clock.now(),
                true,
              );
          });
        } else if (job.kind === "media")
          await this.media.deleteVersion(job.key, job.versionId ?? undefined);
        else {
          if (!job.versionId) throw new Error("Archive version required");
          await this.archives.deleteVersion(job.key, job.versionId);
        }
        const r = await this.db.client.workObjectCleanupJob.updateMany({
          where,
          data: {
            // Keep source-key reconciliation durable: upload expiry does not
            // bound when an already admitted transfer finishes.
            state: job.scan ? "queued" : "done",
            ...(job.scan
              ? {
                  nextAttemptAt: new Date(this.clock.now().getTime() + 3600000),
                }
              : {}),
            holder: null,
            leaseUntil: null,
            lastError: null,
          },
        });
        result.done += r.count;
      } catch {
        const delays = [1, 5, 15, 30, 60];
        const r = await this.db.client.workObjectCleanupJob.updateMany({
          where,
          data: {
            state: "retry",
            holder: null,
            leaseUntil: null,
            attempts: { increment: 1 },
            nextAttemptAt: new Date(
              this.clock.now().getTime() +
                1000 * delays[Math.min(job.attempts, 4)],
            ),
            lastError: "Object cleanup unavailable; retry scheduled.",
          },
        });
        result.retry += r.count;
      }
    }
    return result;
  }
}
