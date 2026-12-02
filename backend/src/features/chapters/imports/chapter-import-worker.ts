import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { ChapterImportRepository } from "./chapter-import.repository";
import {
  ARCHIVE_STORAGE,
  ArchiveInputTooLarge,
  type ArchiveStorage,
} from "../../../core/storage/archive-storage";
import {
  CHAPTER_MEDIA_POLICY_READER,
  IMPORTED_PAGE_PREPARATION,
  type ChapterMediaPolicyReader,
  type ImportedPagePreparation,
} from "../../../shared/contracts/chapters";
import { CLOCK, type Clock } from "../../../shared/contracts/clock";
import { ZipValidationError } from "./zip-reader";
import { readComicArchive } from "./comic-archive-reader";
import { readNovelArchive } from "./novel-document-reader";
@Injectable()
export class ChapterImportWorker {
  constructor(
    @Inject(ChapterImportRepository) readonly repo: ChapterImportRepository,
    @Inject(ARCHIVE_STORAGE) readonly storage: ArchiveStorage,
    @Inject(CHAPTER_MEDIA_POLICY_READER)
    readonly policies: ChapterMediaPolicyReader,
    @Inject(IMPORTED_PAGE_PREPARATION) readonly pages: ImportedPagePreparation,
    @Inject(CLOCK) readonly clock: Clock,
  ) {}
  async runOnce({ limit = 1 }: { limit?: number } = {}) {
    if (limit !== 1)
      throw new Error("Import worker processes one job at a time.");
    await this.reconcile();
    await this.cleanupExpired();
    const now = this.clock.now(),
      holder = randomUUID();
    const job = await this.repo.db.transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM chapter_imports WHERE state='processing' AND source_version_id IS NOT NULL AND expires_at>${now} AND (lease_until IS NULL OR lease_until<=${now}) ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`;
      if (!rows.length) return null;
      const old = await tx.chapterImport.findUniqueOrThrow({
        where: { id: rows[0].id },
      });
      return tx.chapterImport.update({
        where: { id: old.id },
        data: {
          holder,
          fence: { increment: 1 },
          leaseUntil: new Date(now.getTime() + 60000),
          startedAt: old.startedAt ?? now,
        },
      });
    });
    if (!job) return { claimed: 0, ready: 0, rejected: 0 };
    let lost = false,
      renewing = false;
    const where = { id: job.id, state: "processing", holder, fence: job.fence };
    const renew = async () => {
      if (renewing) return;
      renewing = true;
      try {
        const r = await this.repo.db.client.chapterImport.updateMany({
          where: { ...where, leaseUntil: { gt: this.clock.now() } },
          data: { leaseUntil: new Date(this.clock.now().getTime() + 60000) },
        });
        if (r.count !== 1) lost = true;
      } catch {
        lost = true;
      } finally {
        renewing = false;
      }
    };
    const timer = setInterval(() => {
      void renew();
    }, 15000);
    timer.unref();
    const checkpoint = async () => {
      if (lost) throw new Error("Import lease lost");
      if (this.clock.now().getTime() - job.startedAt!.getTime() > 900000)
        throw new ZipValidationError([
          {
            path: "[archive]",
            reason:
              "ZIP processing exceeded the 15 minute time limit. Upload it again.",
          },
        ]);
    };
    try {
      await checkpoint();
      if (job.kind !== "novel_zip") {
        const r = await this.repo.db.client.chapterImport.updateMany({
          where,
          data: {
            state: "rejected",
            manifest: Prisma.DbNull,
            errors: [
              {
                path: "[archive]",
                reason:
                  "Comic ZIP import is retired. Only novel ZIP imports are supported.",
              },
            ],
            totalErrors: 1,
            holder: null,
            leaseUntil: null,
          },
        });
        return { claimed: 1, ready: 0, rejected: r.count };
      }
      const pinnedJob = job;
      const policy = await this.policies.byVersion(job.policyVersion),
        maximum = job.kind === "novel_zip" ? 10000000 : policy.maxChapterBytes,
        storage = this.storage;
      async function* source() {
        let size = 0;
        for await (const chunk of storage.openVersionStream(
          pinnedJob.sourceKey,
          pinnedJob.sourceVersionId!,
          maximum,
        )) {
          size += chunk.length;
          yield chunk;
        }
        if (pinnedJob.declaredSize !== null && size !== pinnedJob.declaredSize)
          throw new ZipValidationError([
            {
              path: "[archive]",
              reason:
                "The uploaded ZIP size does not match the upload request.",
            },
          ]);
      }
      let prepared = 0;
      const manifest =
        job.kind === "novel_zip"
          ? await readNovelArchive(source(), { checkpoint })
          : await readComicArchive(
              source(),
              policy,
              async (i) => {
                await checkpoint();
                const page = await this.pages.prepareImportedPage({
                  ownerId: job.ownerId,
                  workId: job.workId,
                  importId: job.id,
                  index: i.index,
                  bytes: i.bytes,
                  policy,
                });
                prepared++;
                await this.repo.db.client.chapterImport.updateMany({
                  where,
                  data: {
                    progress: Math.min(
                      95,
                      Math.floor((prepared / i.total) * 95),
                    ),
                  },
                });
                return page;
              },
              checkpoint,
            );
      await checkpoint();
      const r = await this.repo.db.client.chapterImport.updateMany({
        where: { ...where, leaseUntil: { gt: this.clock.now() } },
        data: {
          state: "ready",
          manifest: manifest as unknown as Prisma.InputJsonValue,
          progress: 100,
          errors: [],
          totalErrors: 0,
          leaseUntil: null,
          holder: null,
        },
      });
      return { claimed: 1, ready: r.count, rejected: 0 };
    } catch (error) {
      const known =
        error instanceof ZipValidationError
          ? error
          : error instanceof ArchiveInputTooLarge
            ? new ZipValidationError([
                {
                  path: "[archive]",
                  reason: "Compressed ZIP exceeds the size limit.",
                },
              ])
            : null;
      if (known) {
        const r = await this.repo.db.client.chapterImport.updateMany({
          where,
          data: {
            state: "rejected",
            manifest: Prisma.DbNull,
            errors: known.entryErrors,
            totalErrors: known.totalErrors,
            holder: null,
            leaseUntil: null,
          },
        });
        return { claimed: 1, ready: 0, rejected: r.count };
      }
      await this.repo.db.client.chapterImport.updateMany({
        where,
        data: {
          leaseUntil: new Date(this.clock.now().getTime() + 5000),
          holder: null,
        },
      });
      return { claimed: 1, ready: 0, rejected: 0 };
    } finally {
      clearInterval(timer);
    }
  }
  async reconcile() {
    const jobs = await this.repo.db.client.chapterImport.findMany({
      where: {
        state: "awaiting_upload",
        sourceVersionId: null,
        expiresAt: { gt: this.clock.now() },
      },
      orderBy: { createdAt: "asc" },
      take: 20,
    });
    for (const job of jobs)
      try {
        const versions = await this.storage.listSourceVersions(job.sourceKey);
        if (!versions.length) continue;
        if (
          versions.length > 1 &&
          versions[0].createdAt.getTime() === versions[1].createdAt.getTime()
        )
          continue;
        await this.repo.db.client.chapterImport.updateMany({
          where: {
            id: job.id,
            state: "awaiting_upload",
            sourceVersionId: null,
          },
          data: { sourceVersionId: versions[0].versionId, state: "processing" },
        });
      } catch {
        /* Source not yet available; no guessed/latest version. */
      }
  }
  async cleanupExpired() {
    const now = this.clock.now(),
      jobs = await this.repo.db.client.chapterImport.findMany({
        where: {
          expiresAt: { lte: now },
          sourceDeletedAt: null,
          OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }],
        },
        take: 20,
        orderBy: { expiresAt: "asc" },
      });
    for (const job of jobs)
      try {
        const versions = await this.storage.listSourceVersions(job.sourceKey);
        for (const v of versions)
          await this.storage.deleteVersion(job.sourceKey, v.versionId);
        await this.repo.db.client.chapterImport.update({
          where: { id: job.id },
          data: {
            sourceDeletedAt: now,
            ...(job.state !== "committed"
              ? {
                  state: "rejected",
                  manifest: Prisma.DbNull,
                  errors: [
                    {
                      path: "[archive]",
                      reason: "This ZIP import has expired. Upload it again.",
                    },
                  ],
                  totalErrors: 1,
                }
              : {}),
          },
        });
      } catch {
        /* Retain exact keys and retry cleanup without discarding state. */
      }
  }
}
