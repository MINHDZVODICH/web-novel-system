import type { DbTx } from "../../core/database/database.service";
import type {
  ChapterMediaAccess,
  ChapterWorkAccess,
  WorkChapterContext,
  DraftInput,
} from "../../shared/contracts/chapters";
import type { Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { refreshChapterTitleClaims } from "./chapter-title-claims";
export async function validatePublication(
  tx: DbTx,
  w: WorkChapterContext,
  chapterId: string,
  media: ChapterMediaAccess,
  revisionId?: string,
) {
  const c = await tx.chapter.findFirst({
    where: { id: chapterId, workId: w.id },
  });
  if (!c) throw new ApiFailure(404, "CHAPTER_404", "Chapter not found.");
  if (w.locked || w.deletedAt)
    throw new ApiFailure(404, "WORK_404", "Story not found.");
  if (w.status === "completed" && !c.publishedRevisionId)
    throw new ApiFailure(
      409,
      "WORK_409",
      "Only previously published chapters can be published in a completed story.",
    );
  const r = await tx.chapterRevision.findFirst({
    where: { id: revisionId ?? c.draftRevisionId, chapterId: c.id },
  });
  if (!r)
    throw new ApiFailure(
      409,
      "REVISION_409",
      "The saved chapter version is unavailable.",
    );
  const content = r.content as DraftInput["content"],
    fields: { path: string; message: string }[] = [];
  if (r.title.trim().length < 3 || r.title.length > 100)
    fields.push({
      path: "title",
      message: "Enter a title between 3 and 100 characters.",
    });
  if ((w.medium === "novel") !== (content.kind === "text"))
    fields.push({
      path: "content",
      message: "The chapter content does not match this story format.",
    });
  if (
    content.kind === "text" &&
    (content.body.trim().length < 300 || content.body.length > 50000)
  )
    fields.push({
      path: "content.body",
      message:
        "Chapter content must contain between 300 and 50000 characters before publication.",
    });
  if (fields.length)
    throw new ApiFailure(
      400,
      "VALIDATION_400",
      "Please complete the chapter before publication.",
      { fields },
    );
  if (content.kind === "pages")
    await media.validateReady(tx, {
      revisionId: r.id,
      workId: w.id,
      ownerId: w.ownerId,
      policyVersion: r.policyVersion,
    });
  return { chapter: c, revision: r };
}
export async function publishRevision(
  tx: DbTx,
  w: WorkChapterContext,
  id: string,
  deps: {
    media: ChapterMediaAccess;
    works: ChapterWorkAccess;
    clock: Clock;
    actorId: string;
    scheduledRevisionId?: string;
  },
) {
  const { chapter: c, revision: r } = await validatePublication(
    tx,
    w,
    id,
    deps.media,
    deps.scheduledRevisionId,
  );
  if (
    c.scheduledRevisionId &&
    c.scheduledRevisionId !== deps.scheduledRevisionId
  )
    throw new ApiFailure(
      409,
      "SCHEDULE_409",
      "The current version is scheduled for publication.",
    );
  if (
    deps.scheduledRevisionId &&
    c.scheduledRevisionId !== deps.scheduledRevisionId
  )
    throw new ApiFailure(
      409,
      "SCHEDULE_409",
      "This publication schedule is no longer active.",
    );
  const now = deps.clock.now();
  await tx.chapter.update({
    where: { id },
    data: {
      publishedRevisionId: r.id,
      publishedAt: now,
      ...(deps.scheduledRevisionId ? { scheduledRevisionId: null } : {}),
      updatedAt: now,
      version: { increment: 1 },
    },
  });
  await deps.works.applyChange(tx, w.id, {
    chapterDelta: 0,
    publishedDelta: c.publishedRevisionId ? 0 : 1,
    publicationTime: now,
    updatedAt: now,
  });
  await refreshChapterTitleClaims(tx, id);
  await tx.auditLog.create({
    data: {
      actorId: deps.actorId,
      action: "chapter.published",
      resourceType: "chapter",
      resourceId: id,
      metadata: {
        revisionId: r.id,
        mode: deps.scheduledRevisionId ? "scheduled" : "now",
      },
      createdAt: now,
    },
  });
}
