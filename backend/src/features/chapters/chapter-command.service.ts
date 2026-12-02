import { Inject, Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { ChaptersRepository } from "./chapters.repository";
import {
  AUTHOR_WRITE_ACCESS,
  type AuthorWriteAccess,
} from "../../shared/contracts/author-access";
import {
  CHAPTER_WORK_ACCESS,
  type ChapterWorkAccess,
  type WorkChapterContext,
  type ChapterDraft,
} from "../../shared/contracts/chapters";
import type { Principal } from "../../shared/contracts/auth";
import type { DbTx } from "../../core/database/database.service";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { isUUID } from "../../shared/validation/uuid";
function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item).sort(([a], [b]) => a.localeCompare(b)),
        )
      : item,
  );
}
export const commandHash = (value: unknown) =>
  createHash("sha256").update(canonicalJson(value)).digest("hex");
export const versionConflict = () =>
  new ApiFailure(
    409,
    "VERSION_409",
    "This story or chapter has changed. Reload before saving again.",
  );
@Injectable()
export class ChapterCommandService {
  constructor(
    @Inject(ChaptersRepository) readonly repo: ChaptersRepository,
    @Inject(AUTHOR_WRITE_ACCESS) readonly writes: AuthorWriteAccess,
    @Inject(CHAPTER_WORK_ACCESS) readonly works: ChapterWorkAccess,
    @Inject(CLOCK) readonly clock: Clock,
  ) {}
  async run<Result extends object = ChapterDraft>(
    p: Principal,
    workId: string,
    operation: string,
    key: string,
    canonical: (work: WorkChapterContext, prior: Result | null) => unknown,
    execute: (tx: DbTx, work: WorkChapterContext) => Promise<Result>,
  ): Promise<Result> {
    if (!isUUID(key))
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "A valid Idempotency-Key is required.",
      );
    return this.repo.db.transaction(async (tx) => {
      await this.writes.assertAllowed(tx, p);
      const work = await this.works.lockOwned(tx, p.userId, workId),
        now = this.clock.now();
      const where = {
        actorId_operation_key: {
          actorId: p.userId,
          operation,
          key: key.toLowerCase(),
        },
      };
      const prior = await tx.chapterCommandReceipt.findUnique({ where });
      const hash = commandHash(
        canonical(work, prior ? (prior.result as unknown as Result) : null),
      );
      if (prior) {
        if (
          prior.workId !== workId ||
          prior.payloadHash !== hash ||
          prior.retryUntil <= now
        )
          throw new ApiFailure(
            409,
            "IDEMPOTENCY_409",
            "This command cannot be reused. Reload the chapter before starting another request.",
          );
        return prior.result as unknown as Result;
      }
      const result = await execute(tx, work);
      await tx.chapterCommandReceipt.create({
        data: {
          actorId: p.userId,
          operation,
          key: key.toLowerCase(),
          workId,
          payloadHash: hash,
          result: result as unknown as Prisma.InputJsonValue,
          createdAt: now,
          retryUntil: new Date(now.getTime() + 86400000),
          retainUntil: new Date(now.getTime() + 2592000000),
        },
      });
      return result;
    });
  }
}
