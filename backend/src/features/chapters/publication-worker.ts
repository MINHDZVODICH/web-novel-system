import { Inject, Injectable, Optional } from "@nestjs/common";
import type { ChapterSchedule } from "@prisma/client";
import { CatalogCacheService } from "../catalog/catalog-cache.service";
import { ChapterScheduleRepository } from "./chapter-schedule.repository";
import { ChapterDraftService } from "./chapter-draft.service";
import { publishRevision } from "./publication-mutation";
import {
  SCHEDULED_AUTHOR_ACCESS,
  type ScheduledAuthorAccess,
} from "../../shared/contracts/chapters";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
class BlockedPublication extends Error {}
export type PublicationOutcome = "done" | "blocked" | "retry" | "stale";
@Injectable()
export class ChapterPublicationWorker {
  constructor(
    @Inject(ChapterScheduleRepository) readonly repo: ChapterScheduleRepository,
    @Inject(ChapterDraftService) readonly drafts: ChapterDraftService,
    @Inject(SCHEDULED_AUTHOR_ACCESS) readonly authors: ScheduledAuthorAccess,
    @Inject(CLOCK) readonly clock: Clock,
    @Optional()
    @Inject(CatalogCacheService)
    private readonly cache?: CatalogCacheService,
  ) {}
  async runOnce({ limit = 20 }: { limit?: number } = {}) {
    const claims = await this.repo.claim(limit, this.clock);
    const result = {
      claimed: claims.length,
      done: 0,
      blocked: 0,
      retry: 0,
      stale: 0,
    };
    for (const claim of claims) {
      const outcome = await this.process(claim);
      result[outcome]++;
    }
    return result;
  }
  async process(claim: ChapterSchedule): Promise<PublicationOutcome> {
    try {
      const outcome = await this.repo.db.transaction(async (tx) => {
        const access = await this.authors.checkAndLock(tx, claim.actorId);
        if (!access.allowed)
          throw new BlockedPublication(
            access.reason ?? "Author access is currently restricted.",
          );
        const workRow = await tx.chapter.findUnique({
          where: { id: claim.chapterId },
          select: { workId: true },
        });
        if (!workRow) return "stale" as const;
        let work;
        try {
          work = await this.drafts.works.lockOwned(
            tx,
            claim.actorId,
            workRow.workId,
          );
        } catch (error) {
          if (error instanceof ApiFailure && error.status === 404)
            throw new BlockedPublication("The story is unavailable or locked.");
          throw error;
        }
        const chapter = await this.drafts.repo.lock(
          tx,
          work.id,
          claim.chapterId,
        );
        await tx.$queryRaw`SELECT id FROM chapter_schedules WHERE id=${claim.id}::uuid FOR UPDATE`;
        const current = await tx.chapterSchedule.findUnique({
          where: { id: claim.id },
        });
        if (
          !current ||
          current.holder !== claim.holder ||
          current.fence !== claim.fence ||
          !["queued", "blocked", "retry"].includes(current.state) ||
          !current.leaseUntil ||
          current.leaseUntil <= this.clock.now() ||
          chapter.scheduledRevisionId !== claim.revisionId
        )
          return "stale" as const;
        await publishRevision(tx, work, chapter.id, {
          media: this.drafts.media,
          works: this.drafts.works,
          clock: this.clock,
          actorId: claim.actorId,
          scheduledRevisionId: claim.revisionId,
        });
        await tx.chapterSchedule.update({
          where: { id: claim.id },
          data: {
            state: "done",
            leaseUntil: null,
            holder: null,
            lastError: null,
            attempts: current.attempts + 1,
          },
        });
        return "done" as const;
      });
      if (outcome === "done") {
        await this.cache?.bumpCatalogVersion();
      }
      return outcome;
    } catch (error) {
      const blocked =
        error instanceof BlockedPublication ||
        (error instanceof ApiFailure &&
          [400, 403, 404, 409].includes(error.status));
      const message =
        error instanceof BlockedPublication || error instanceof ApiFailure
          ? error.message
          : "Publication is temporarily unavailable. The server will retry.";
      const result = await this.repo.postpone(
        claim.id,
        claim.holder ?? "",
        claim.fence,
        blocked ? "blocked" : "retry",
        message,
        claim.attempts + 1,
        this.clock,
      );
      return result.count ? (blocked ? "blocked" : "retry") : "stale";
    }
  }
}
