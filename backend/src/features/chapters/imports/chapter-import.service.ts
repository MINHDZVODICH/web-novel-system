import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { ChapterImport } from "@prisma/client";
import { ChapterImportRepository } from "./chapter-import.repository";
import {
  ChapterCommandService,
  versionConflict,
} from "../chapter-command.service";
import { ChaptersRepository } from "../chapters.repository";
import { parse } from "../chapters.dto";
import {
  AUTHOR_READ_ACCESS,
  type AuthorReadAccess,
} from "../../../shared/contracts/author-access";
import {
  CHAPTER_MEDIA_POLICY_READER,
  type ChapterMediaPolicyReader,
} from "../../../shared/contracts/chapters";
import type { Principal } from "../../../shared/contracts/auth";
import {
  ARCHIVE_STORAGE,
  type ArchiveStorage,
} from "../../../core/storage/archive-storage";
import { ApiFailure } from "../../../shared/filters/api-exception.filter";
const requestSchema = z
  .object({
    chapterId: z.uuid().optional(),
    kind: z.enum(["novel_zip"]),
    expectedWorkVersion: z.number().int().positive().optional(),
    expectedVersion: z.number().int().positive().optional(),
    fileName: z.string().min(1).max(255),
    sizeBytes: z.number().int().positive().max(209715200),
    policyVersion: z.number().int().positive(),
  })
  .strict();
@Injectable()
export class ChapterImportService {
  constructor(
    @Inject(ChapterImportRepository) readonly repo: ChapterImportRepository,
    @Inject(ChapterCommandService) readonly commands: ChapterCommandService,
    @Inject(ChaptersRepository) readonly chapters: ChaptersRepository,
    @Inject(AUTHOR_READ_ACCESS) readonly reads: AuthorReadAccess,
    @Inject(CHAPTER_MEDIA_POLICY_READER)
    readonly policies: ChapterMediaPolicyReader,
    @Inject(ARCHIVE_STORAGE) readonly storage: ArchiveStorage,
  ) {}
  async requestImport(
    p: Principal,
    workId: string,
    body: unknown,
    key: string,
  ) {
    const input = parse(requestSchema, body),
      result = await this.commands.run<{ importId: string }>(
        p,
        workId,
        "import:create",
        key,
        () => input,
        async (tx, w) => {
          if (
            w.medium !== "novel" ||
            input.kind !== "novel_zip" ||
            input.chapterId
          )
            throw new ApiFailure(
              400,
              "VALIDATION_400",
              "Choose the ZIP import for this story format.",
            );
          if (
            input.expectedWorkVersion !== undefined &&
            w.version !== input.expectedWorkVersion
          )
            throw versionConflict();
          let chapter = null;
          if (input.chapterId) {
            chapter = await this.chapters.lock(tx, workId, input.chapterId);
            if (chapter.version !== input.expectedVersion)
              throw versionConflict();
            if (chapter.scheduledRevisionId)
              throw new ApiFailure(
                409,
                "SCHEDULE_409",
                "The current version is scheduled for publication.",
              );
          }
          if (
            w.status === "completed" &&
            (!chapter || !chapter.publishedRevisionId)
          )
            throw new ApiFailure(
              409,
              "WORK_409",
              "Completed stories cannot have new chapters.",
            );
          const policy = await this.policies.current(tx);
          if (policy.version !== input.policyVersion)
            throw new ApiFailure(
              409,
              "MEDIA_POLICY_409",
              "The image limits have changed. Reload the editor.",
            );
          const maximum =
            input.kind === "novel_zip" ? 10000000 : policy.maxChapterBytes;
          if (input.sizeBytes > maximum)
            throw new ApiFailure(
              400,
              "VALIDATION_400",
              "The ZIP exceeds the compressed size limit.",
            );
          const id = randomUUID(),
            now = this.commands.clock.now();
          await tx.chapterImport.create({
            data: {
              id,
              ownerId: p.userId,
              workId,
              chapterId: input.chapterId,
              kind: input.kind,
              policyVersion: policy.version,
              sourceKey: `archives/${p.userId}/${id}/source.zip`,
              declaredSize: input.sizeBytes,
              fileName: input.fileName,
              expiresAt: new Date(now.getTime() + 86400000),
              createdAt: now,
            },
          });
          return { importId: id };
        },
      );
    const job = await this.repo.db.client.chapterImport.findUniqueOrThrow({
      where: { id: result.importId },
    });
    try {
      return {
        importId: job.id,
        import: this.map(job),
        upload: {
          ...(await this.storage.createUpload({
            id: job.id,
            key: job.sourceKey,
            sizeBytes: job.declaredSize!,
          })),
          expiresAt: new Date(
            this.commands.clock.now().getTime() + 300000,
          ).toISOString(),
        },
      };
    } catch {
      throw new ApiFailure(
        503,
        "IMPORT_503",
        "ZIP upload is currently unavailable. Retry the same request.",
      );
    }
  }
  async getOwned(p: Principal, id: string) {
    await this.reads.assertAllowed(p);
    return this.repo.db.transaction(async (tx) => {
      const job = await tx.chapterImport.findUnique({ where: { id } });
      if (!job || job.ownerId !== p.userId)
        throw new ApiFailure(404, "IMPORT_404", "ZIP import not found.");
      await this.commands.works.lockOwned(tx, p.userId, job.workId);
      return this.map(job);
    });
  }
  async completeImport(p: Principal, id: string) {
    const snapshot = await this.getOwned(p, id),
      job = await this.repo.db.client.chapterImport.findUniqueOrThrow({
        where: { id },
      });
    if (job.sourceVersionId) return snapshot;
    const versions = await this.storage.listSourceVersions(job.sourceKey);
    if (
      versions.length > 1 &&
      versions[0].createdAt.getTime() === versions[1].createdAt.getTime()
    )
      throw new ApiFailure(
        409,
        "IMPORT_UPLOAD_409",
        "The first upload version is ambiguous. Start a new ZIP upload.",
      );
    if (!versions.length)
      throw new ApiFailure(
        409,
        "IMPORT_UPLOAD_409",
        "The ZIP upload is not complete. Try checking it again.",
      );
    return this.repo.db.transaction(async (tx) => {
      await this.commands.writes.assertAllowed(tx, p);
      await this.commands.works.lockOwned(tx, p.userId, job.workId);
      await tx.$queryRaw`SELECT id FROM chapter_imports WHERE id=${id}::uuid FOR UPDATE`;
      const current = await tx.chapterImport.findUniqueOrThrow({
        where: { id },
      });
      if (current.expiresAt <= this.commands.clock.now())
        throw new ApiFailure(
          409,
          "IMPORT_409",
          "This ZIP import has expired. Upload it again.",
        );
      if (!current.sourceVersionId)
        await tx.chapterImport.update({
          where: { id },
          data: { sourceVersionId: versions[0].versionId, state: "processing" },
        });
      return this.map(
        await tx.chapterImport.findUniqueOrThrow({ where: { id } }),
      );
    });
  }
  map(j: ChapterImport) {
    const manifest = j.manifest as any;
    return {
      id: j.id,
      workId: j.workId,
      chapterId: j.chapterId,
      kind: j.kind,
      state: j.state,
      progress: j.progress,
      errors: j.errors,
      totalErrors: j.totalErrors,
      expiresAt: j.expiresAt.toISOString(),
      manifest:
        j.state !== "ready"
          ? null
          : manifest?.kind === "chapters"
            ? {
                kind: "chapters",
                chapters: manifest.chapters.map((c: any) => ({
                  number: c.number,
                  title: c.title,
                })),
              }
            : manifest,
    };
  }
}
