import { Inject, Injectable } from "@nestjs/common";
import {
  ChapterCommandService,
  versionConflict,
} from "./chapter-command.service";
import { ChapterDraftService } from "./chapter-draft.service";
import {
  futurePublicationTime,
  scheduleRevision,
} from "./chapter-schedule.repository";
import {
  scheduleSchema,
  cancelScheduleSchema,
  bulkLaterSchema,
  normalizeDraft,
  parse,
} from "./chapters.dto";
import type { Principal } from "../../shared/contracts/auth";
import type { ChapterDraft } from "../../shared/contracts/chapters";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { refreshChapterTitleClaims } from "./chapter-title-claims";
@Injectable()
export class ChapterScheduleService {
  constructor(
    @Inject(ChapterCommandService) readonly commands: ChapterCommandService,
    @Inject(ChapterDraftService) readonly drafts: ChapterDraftService,
  ) {}
  async schedule(
    p: Principal,
    workId: string,
    id: string,
    body: unknown,
    key: string,
  ) {
    const raw = parse(scheduleSchema, body),
      input = {
        ...raw,
        ...(raw.draft ? { draft: normalizeDraft(raw.draft) } : {}),
      };
    return this.commands.run(
      p,
      workId,
      "schedule:" + id,
      key,
      () => input,
      async (tx, w) => {
        const c = await this.drafts.repo.lock(tx, workId, id);
        if (c.version !== input.expectedVersion) throw versionConflict();
        if (c.scheduledRevisionId)
          throw new ApiFailure(
            409,
            "SCHEDULE_409",
            "The current version is scheduled for publication.",
          );
        if (input.draft)
          await this.drafts.saveInTx(tx, w, id, {
            ...input.draft,
            expectedVersion: input.expectedVersion,
          });
        const at = futurePublicationTime(input.publishAt, this.commands.clock);
        await scheduleRevision(tx, w, id, p.userId, at, {
          media: this.drafts.media,
          works: this.drafts.works,
          clock: this.commands.clock,
        });
        return this.drafts.map(tx, id);
      },
    );
  }
  async cancel(
    p: Principal,
    workId: string,
    id: string,
    body: unknown,
    key: string,
  ) {
    const input = parse(cancelScheduleSchema, body);
    return this.commands.run(
      p,
      workId,
      "cancel:" + id,
      key,
      () => input,
      async (tx, w) => {
        const c = await this.drafts.repo.lock(tx, workId, id);
        if (c.version !== input.expectedVersion) throw versionConflict();
        if (!c.scheduledRevisionId)
          throw new ApiFailure(
            409,
            "SCHEDULE_409",
            "This chapter has no active publication schedule.",
          );
        const jobs = await tx.$queryRaw<
          { id: string }[]
        >`SELECT id FROM chapter_schedules WHERE chapter_id=${id}::uuid AND revision_id=${c.scheduledRevisionId}::uuid AND state IN ('queued','blocked','retry') FOR UPDATE`;
        if (jobs.length !== 1)
          throw new ApiFailure(
            409,
            "SCHEDULE_409",
            "This publication schedule has already completed. Reload the chapter.",
          );
        const now = this.commands.clock.now();
        await tx.chapterSchedule.update({
          where: { id: jobs[0].id },
          data: { state: "cancelled", holder: null, leaseUntil: null },
        });
        await tx.chapter.update({
          where: { id },
          data: {
            scheduledRevisionId: null,
            version: { increment: 1 },
            updatedAt: now,
          },
        });
        await this.drafts.works.applyChange(tx, w.id, {
          chapterDelta: 0,
          publishedDelta: 0,
          updatedAt: now,
        });
        await refreshChapterTitleClaims(tx, id);
        return this.drafts.map(tx, id);
      },
    );
  }
  async scheduleSelected(
    p: Principal,
    workId: string,
    body: unknown,
    key: string,
  ): Promise<ChapterDraft[]> {
    const input = parse(bulkLaterSchema, body);
    return this.commands.run<ChapterDraft[]>(
      p,
      workId,
      "schedule:selection",
      key,
      () => input,
      async (tx, w) => {
        if (w.version !== input.expectedWorkVersion) throw versionConflict();
        const sorted = [...input.items].sort((a, b) =>
          a.chapterId.localeCompare(b.chapterId),
        );
        for (const item of sorted) {
          const c = await this.drafts.repo.lock(tx, workId, item.chapterId);
          if (c.version !== item.expectedVersion) throw versionConflict();
          if (c.scheduledRevisionId)
            throw new ApiFailure(
              409,
              "SCHEDULE_409",
              "The current version is scheduled for publication.",
            );
        }
        const at = futurePublicationTime(input.publishAt, this.commands.clock);
        for (const item of sorted)
          await scheduleRevision(tx, w, item.chapterId, p.userId, at, {
            media: this.drafts.media,
            works: this.drafts.works,
            clock: this.commands.clock,
          });
        return Promise.all(
          input.items.map((x) => this.drafts.map(tx, x.chapterId)),
        );
      },
    );
  }
}
