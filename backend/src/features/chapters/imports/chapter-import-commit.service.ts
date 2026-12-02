import { Inject, Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { ChapterImportRepository } from "./chapter-import.repository";
import {
  ChapterCommandService,
  commandHash,
  versionConflict,
} from "../chapter-command.service";
import { ChapterDraftService } from "../chapter-draft.service";
import { parse, normalizeDraft, draftSchema } from "../chapters.dto";
import type { DbTx } from "../../../core/database/database.service";
import type { ChapterDraft, WorkChapterContext } from "../../../shared/contracts/chapters";
import type { Principal } from "../../../shared/contracts/auth";
import { ApiFailure } from "../../../shared/filters/api-exception.filter";
import { readNovelArchive } from "./novel-document-reader";
import { ZipValidationError } from "./zip-reader";
const inputSchema = z
  .object({
    expectedVersion: z.number().int().positive().optional(),
    expectedWorkVersion: z.number().int().positive().optional(),
    number: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
    title: z
      .string()
      .trim()
      .refine(
        (s) => s.length <= 100,
        "Chapter titles must be at most 100 characters.",
      )
      .optional(),
    policyVersion: z.number().int().positive(),
  })
  .strict();
type Result = ChapterDraft | { items: ChapterDraft[]; workVersion: number };
type ArchiveChapters = Awaited<ReturnType<typeof readNovelArchive>>["chapters"];
@Injectable()
export class ChapterImportCommitService {
  constructor(
    @Inject(ChapterImportRepository) readonly repo: ChapterImportRepository,
    @Inject(ChapterCommandService) readonly commands: ChapterCommandService,
    @Inject(ChapterDraftService) readonly drafts: ChapterDraftService,
  ) {}

  async importArchive(
    p: Principal,
    workId: string,
    version: unknown,
    file: { originalname: string; buffer: Buffer } | undefined,
    key: string,
  ) {
    const expectedWorkVersion = parse(
      z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int()),
      version,
    );
    if (!file || !/\.zip$/i.test(file.originalname) || !file.buffer.length || file.buffer.length > 10_000_000) {
      throw new ApiFailure(400, "VALIDATION_400", "Choose a ZIP file up to 10 MB.");
    }

    await this.drafts.reads.assertAllowed(p);
    const archive = file.buffer;
    async function* source() {
      yield archive;
    }
    const { chapters } = await readNovelArchive(source(), {
      requireConsecutiveNumbers: false,
    }).catch((error: unknown) => {
      if (!(error instanceof ZipValidationError)) throw error;
      throw new ApiFailure(400, "IMPORT_ZIP_400", error.message, {
        entries: error.entryErrors,
        totalErrors: error.totalErrors,
      });
    });
    const sha256 = createHash("sha256").update(archive).digest("hex");

    return this.commands.run(
      p, workId, "import:direct", key,
      () => ({ expectedWorkVersion, sha256 }),
      async (tx, work) => {
        if (work.version !== expectedWorkVersion) throw versionConflict();
        if (work.medium !== "novel") {
          throw new ApiFailure(400, "VALIDATION_400", "Choose a novel to import chapters.");
        }
        const policy = await this.drafts.policies.current(tx);
        const numberedDrafts = chapters.map((chapter, index) => ({
          ...chapter,
          number: work.chapterCount + index + 1,
        }));
        const result = await this.saveNovelDrafts(tx, work, numberedDrafts, policy.version);
        return { importedCount: result.items.length, workVersion: result.workVersion };
      },
    );
  }

  private async saveNovelDrafts(
    tx: DbTx,
    work: WorkChapterContext,
    chapters: ArchiveChapters,
    policyVersion: number,
  ) {
    const entries = chapters.map(({ number, title, body }) => ({
      number,
      draft: normalizeDraft(parse(draftSchema, {
        title,
        content: { kind: "text", body },
        sourceMode: "text",
        policyVersion,
      })),
    }));
    const items = await this.drafts.insertDrafts(tx, work, entries);
    return { items, workVersion: items[0].workVersion };
  }

  async commit(
    p: Principal,
    importId: string,
    body: unknown,
    key: string,
  ): Promise<Result> {
    const input = parse(inputSchema, body),
      job = await this.repo.db.client.chapterImport.findUnique({
        where: { id: importId },
      });
    if (!job || job.ownerId !== p.userId)
      throw new ApiFailure(404, "IMPORT_404", "ZIP import not found.");
    return this.commands.run<Result>(
      p,
      job.workId,
      "import:commit:" + importId,
      key,
      () => input,
      async (tx, w) => {
        await tx.$queryRaw`SELECT id FROM chapter_imports WHERE id=${importId}::uuid FOR UPDATE`;
        const current = await tx.chapterImport.findUniqueOrThrow({
            where: { id: importId },
          }),
          hash = commandHash(input);
        if (current.state === "committed") {
          if (current.committedHash !== hash || !current.committedResult)
            throw new ApiFailure(
              409,
              "IMPORT_409",
              "This ZIP has already been saved. Reload its chapter before editing again.",
            );
          return current.committedResult as unknown as Result;
        }
        if (
          current.state !== "ready" ||
          current.expiresAt <= this.commands.clock.now() ||
          !current.manifest
        )
          throw new ApiFailure(
            409,
            "IMPORT_409",
            "This ZIP is not ready or has expired. Check it or upload it again.",
          );
        const manifest = current.manifest as any;
        let result: Result;
        if (current.kind === "novel_zip") {
          if (
            input.expectedWorkVersion === undefined ||
            input.expectedVersion !== undefined ||
            input.number !== undefined ||
            input.title !== undefined
          )
            throw new ApiFailure(
              400,
              "VALIDATION_400",
              "Novel ZIP imports require a story version and use chapter numbers and titles from the ZIP.",
            );
          if (input.expectedWorkVersion !== w.version) throw versionConflict();
          if (
            manifest.kind !== "chapters" ||
            !Array.isArray(manifest.chapters) ||
            !manifest.chapters.length ||
            manifest.chapters.length > 200
          )
            throw new ApiFailure(
              409,
              "IMPORT_409",
              "The prepared chapter list is invalid. Upload the ZIP again.",
            );
          result = await this.saveNovelDrafts(tx, w, manifest.chapters, input.policyVersion);
        } else {
          if (manifest.kind !== "pages" || !Array.isArray(manifest.pages))
            throw new ApiFailure(
              409,
              "IMPORT_409",
              "The prepared page list is invalid. Upload the ZIP again.",
            );
          const draft = (title: string) =>
            normalizeDraft(
              parse(draftSchema, {
                title,
                content: { kind: "pages", pages: manifest.pages },
                sourceMode: "zip",
                policyVersion: input.policyVersion,
              }),
            );
          if (current.chapterId) {
            if (
              input.expectedVersion === undefined ||
              input.number !== undefined
            )
              throw new ApiFailure(
                400,
                "VALIDATION_400",
                "Use the chapter version to save into this chapter; its number cannot be edited.",
              );
            if (
              input.expectedWorkVersion !== undefined &&
              input.expectedWorkVersion !== w.version
            )
              throw versionConflict();
            const c = await this.drafts.repo.lock(tx, w.id, current.chapterId),
              prior = await tx.chapterRevision.findUniqueOrThrow({
                where: { id: c.draftRevisionId },
              });
            result = await this.drafts.saveInTx(tx, w, c.id, {
              ...draft(input.title ?? prior.title),
              expectedVersion: input.expectedVersion,
            });
          } else {
            if (
              input.expectedWorkVersion === undefined ||
              input.expectedVersion !== undefined
            )
              throw new ApiFailure(
                400,
                "VALIDATION_400",
                "Use the story version to create a chapter from this ZIP.",
              );
            result = await this.drafts.createInTx(tx, w, {
              ...draft(input.title ?? ""),
              number: input.number,
              expectedWorkVersion: input.expectedWorkVersion,
            });
          }
        }
        await tx.chapterImport.update({
          where: { id: importId },
          data: {
            state: "committed",
            committedHash: hash,
            committedResult: result as unknown as Prisma.InputJsonValue,
          },
        });
        return result;
      },
    );
  }
}
