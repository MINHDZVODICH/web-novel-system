import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import {
  DatabaseService,
  type DbTx,
} from "../../core/database/database.service";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import type { Clock } from "../../shared/contracts/clock";
import type {
  ChapterMediaAccess,
  ChapterWorkAccess,
  WorkChapterContext,
} from "../../shared/contracts/chapters";
import { validatePublication } from "./publication-mutation";
import { refreshChapterTitleClaims } from "./chapter-title-claims";

export function futurePublicationTime(value: string, clock: Clock): Date {
  const date = new Date(value);
  if (
    !Number.isFinite(date.getTime()) ||
    date.getTime() <= clock.now().getTime()
  )
    throw new ApiFailure(
      400,
      "VALIDATION_400",
      "Choose a future publication time.",
      {
        fields: [
          { path: "publishAt", message: "Choose a future publication time." },
        ],
      },
    );
  return date;
}
export async function scheduleRevision(
  tx: DbTx,
  work: WorkChapterContext,
  chapterId: string,
  actorId: string,
  publishAt: Date,
  deps: { media: ChapterMediaAccess; works: ChapterWorkAccess; clock: Clock },
) {
  const { chapter, revision } = await validatePublication(
    tx,
    work,
    chapterId,
    deps.media,
  );
  if (chapter.scheduledRevisionId)
    throw new ApiFailure(
      409,
      "SCHEDULE_409",
      "The current version is scheduled for publication.",
    );
  const now = deps.clock.now();
  await tx.chapterSchedule.create({
    data: {
      id: randomUUID(),
      chapterId,
      revisionId: revision.id,
      actorId,
      publishAt,
      nextAttemptAt: publishAt,
      createdAt: now,
    },
  });
  await tx.chapter.update({
    where: { id: chapterId },
    data: {
      scheduledRevisionId: revision.id,
      version: { increment: 1 },
      updatedAt: now,
    },
  });
  await deps.works.applyChange(tx, work.id, {
    chapterDelta: 0,
    publishedDelta: 0,
    updatedAt: now,
  });
  await refreshChapterTitleClaims(tx, chapterId);
}
@Injectable()
export class ChapterScheduleRepository {
  constructor(@Inject(DatabaseService) readonly db: DatabaseService) {}
  async claim(limit: number, clock: Clock) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 20)
      throw new Error("Publication batch limit must be 1..20.");
    const now = clock.now(),
      holder = randomUUID();
    return this.db.transaction(async (tx) => {
      const ids = await tx.$queryRaw<{ id: string }[]>(
        Prisma.sql`SELECT id FROM chapter_schedules WHERE state IN ('queued','blocked','retry') AND publish_at<=${now} AND next_attempt_at<=${now} AND (lease_until IS NULL OR lease_until<=${now}) ORDER BY publish_at,id LIMIT ${limit} FOR UPDATE SKIP LOCKED`,
      );
      const claims = [];
      for (const row of ids)
        claims.push(
          await tx.chapterSchedule.update({
            where: { id: row.id },
            data: {
              holder,
              leaseUntil: new Date(now.getTime() + 60000),
              fence: { increment: 1 },
            },
          }),
        );
      return claims;
    });
  }
  async postpone(
    id: string,
    holder: string,
    fence: number,
    state: "blocked" | "retry",
    message: string,
    attempts: number,
    clock: Clock,
  ) {
    const waits = [1000, 5000, 15000, 30000, 60000];
    const now = clock.now(),
      delay =
        state === "blocked"
          ? 60000
          : waits[Math.min(attempts - 1, waits.length - 1)];
    return this.db.client.chapterSchedule.updateMany({
      where: {
        id,
        holder,
        fence,
        state: { in: ["queued", "blocked", "retry"] },
        leaseUntil: { gt: now },
      },
      data: {
        state,
        attempts,
        lastError: message.slice(0, 1000),
        nextAttemptAt: new Date(now.getTime() + delay),
        leaseUntil: null,
        holder: null,
      },
    });
  }
}
