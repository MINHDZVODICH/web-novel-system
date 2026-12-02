import { publishRevision } from "./publication-mutation";
import {
  futurePublicationTime,
  scheduleRevision,
} from "./chapter-schedule.repository";
import { refreshChapterTitleClaims } from "./chapter-title-claims";
import {
  CHAPTER_MEDIA_POLICY_READER,
  type ChapterMediaPolicyReader,
} from "../../shared/contracts/chapters";
import { Inject, Injectable, Optional } from "@nestjs/common";
import { Prisma, type Chapter } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { CatalogCacheService } from "../catalog/catalog-cache.service";
import { ChaptersRepository } from "./chapters.repository";
import {
  ChapterCommandService,
  versionConflict,
} from "./chapter-command.service";
import {
  createSchema,
  saveSchema,
  normalizeDraft,
  parse,
  querySchema,
} from "./chapters.dto";
import { chapterState } from "./chapter-state";
import {
  AUTHOR_READ_ACCESS,
  type AuthorReadAccess,
} from "../../shared/contracts/author-access";
import {
  CHAPTER_WORK_ACCESS,
  CHAPTER_MEDIA_ACCESS,
  type ChapterWorkAccess,
  type ChapterMediaAccess,
  type DraftInput,
  type ChapterDraft,
  type WorkChapterContext,
} from "../../shared/contracts/chapters";
import type { DbTx } from "../../core/database/database.service";
import type { Principal } from "../../shared/contracts/auth";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
@Injectable()
export class ChapterDraftService {
  constructor(
    @Inject(ChaptersRepository) readonly repo: ChaptersRepository,
    @Inject(ChapterCommandService) readonly commands: ChapterCommandService,
    @Inject(AUTHOR_READ_ACCESS) readonly reads: AuthorReadAccess,
    @Inject(CHAPTER_WORK_ACCESS) readonly works: ChapterWorkAccess,
    @Inject(CHAPTER_MEDIA_ACCESS) readonly media: ChapterMediaAccess,
    @Inject(CHAPTER_MEDIA_POLICY_READER)
    readonly policies: ChapterMediaPolicyReader,
    @Optional()
    @Inject(CatalogCacheService)
    private readonly cache?: CatalogCacheService,
  ) {}
  async create(p: Principal, workId: string, body: unknown, key: string) {
    const input = normalizeDraft(parse(createSchema, body));
    const result = await this.commands.run(
      p,
      workId,
      "create",
      key,
      (w, prior) => ({
        ...input,
        number: input.number ?? prior?.number ?? w.chapterCount + 1,
      }),
      (tx, w) => this.createInTx(tx, w, input),
    );
    if (input.publication?.kind === "now") {
      await this.cache?.bumpCatalogVersion();
    }
    return result;
  }
  async createInTx(
    tx: DbTx,
    w: WorkChapterContext,
    input: import("../../shared/contracts/chapters").NewChapterInput,
  ): Promise<ChapterDraft> {
    const scheduleAt =
      input.publication?.kind === "later"
        ? futurePublicationTime(
            input.publication.publishAt,
            this.commands.clock,
          )
        : null;
    if (w.version !== input.expectedWorkVersion) throw versionConflict();
    const created = (
      await this.insertDrafts(tx, w, [
        { number: input.number ?? w.chapterCount + 1, draft: input },
      ])
    )[0];
    if (scheduleAt) {
      await scheduleRevision(tx, w, created.id, w.ownerId, scheduleAt, {
        media: this.media,
        works: this.works,
        clock: this.commands.clock,
      });
      return this.map(tx, created.id);
    }
    if (input.publication) {
      await publishRevision(tx, w, created.id, {
        media: this.media,
        works: this.works,
        clock: this.commands.clock,
        actorId: w.ownerId,
      });
      return this.map(tx, created.id);
    }
    return created;
  }
  async insertDrafts(
    tx: DbTx,
    w: WorkChapterContext,
    entries: { number: number; draft: DraftInput }[],
  ): Promise<ChapterDraft[]> {
    if (w.status === "completed")
      throw new ApiFailure(
        409,
        "WORK_409",
        "Completed stories cannot have new chapters.",
      );
    const start = entries[0]?.number,
      count = entries.length;
    if (
      !count ||
      !Number.isSafeInteger(start) ||
      start < 1 ||
      start > w.chapterCount + 1 ||
      entries.some(
        (e, i) => !Number.isSafeInteger(e.number) || e.number !== start + i,
      )
    )
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "Choose consecutive chapter positions between 1 and the next chapter number.",
      );
    const shifted = await tx.chapter.findMany({
      where: { workId: w.id, number: { gte: BigInt(start) } },
      orderBy: { id: "asc" },
      select: { id: true, number: true },
    });
    if (
      shifted.some(
        (c) => c.number + BigInt(count) > BigInt(Number.MAX_SAFE_INTEGER),
      )
    )
      throw new ApiFailure(
        409,
        "CHAPTER_409",
        "The chapter number cannot be represented safely.",
      );
    for (const c of shifted)
      await tx.$queryRaw`SELECT id FROM chapters WHERE id=${c.id}::uuid FOR UPDATE`;
    await tx.chapter.updateMany({
      where: { workId: w.id, number: { gte: BigInt(start) } },
      data: { number: { increment: count }, version: { increment: 1 } },
    });
    const ids: string[] = [],
      now = this.commands.clock.now();
    for (const entry of entries) {
      const id = randomUUID(),
        revisionId = randomUUID();
      await tx.chapter.create({
        data: {
          id,
          workId: w.id,
          number: BigInt(entry.number),
          draftRevisionId: revisionId,
          createdAt: now,
          updatedAt: now,
        },
      });
      await this.writeRevision(tx, w, id, revisionId, 1, entry.draft);
      ids.push(id);
    }
    await this.works.applyChange(tx, w.id, {
      chapterDelta: count,
      publishedDelta: 0,
      updatedAt: now,
    });
    return Promise.all(ids.map((id) => this.map(tx, id)));
  }
  async save(
    p: Principal,
    workId: string,
    id: string,
    body: unknown,
    key: string,
  ) {
    const input = normalizeDraft(parse(saveSchema, body));
    return this.commands.run(
      p,
      workId,
      "save:" + id,
      key,
      () => input,
      (tx, w) => this.saveInTx(tx, w, id, input),
    );
  }
  async saveInTx(
    tx: DbTx,
    w: WorkChapterContext,
    id: string,
    input: import("../../shared/contracts/chapters").SaveChapterInput,
  ): Promise<ChapterDraft> {
    const c = await this.repo.lock(tx, w.id, id);
    if (c.version !== input.expectedVersion) throw versionConflict();
    if (c.scheduledRevisionId)
      throw new ApiFailure(
        409,
        "SCHEDULE_409",
        "The current version is scheduled for publication.",
      );
    if (w.status === "completed" && !c.publishedRevisionId)
      throw new ApiFailure(
        409,
        "WORK_409",
        "Only published chapters can be edited in a completed story.",
      );
    const prior = await tx.chapterRevision.findUniqueOrThrow({
        where: { id: c.draftRevisionId },
      }),
      revisionId = randomUUID();
    await this.writeRevision(tx, w, id, revisionId, prior.sequence + 1, input);
    await tx.chapter.update({
      where: { id },
      data: {
        draftRevisionId: revisionId,
        version: { increment: 1 },
        updatedAt: this.commands.clock.now(),
      },
    });
    await this.refreshClaims(tx, id);
    await this.works.applyChange(tx, w.id, {
      chapterDelta: 0,
      publishedDelta: 0,
      updatedAt: this.commands.clock.now(),
    });
    return this.map(tx, id);
  }
  async writeRevision(
    tx: DbTx,
    w: WorkChapterContext,
    id: string,
    revisionId: string,
    sequence: number,
    d: DraftInput,
  ) {
    if ((w.medium === "novel") !== (d.content.kind === "text"))
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "The chapter content does not match this story format.",
      );
    const policy = await this.policies.current(tx);
    if (policy.version !== d.policyVersion)
      throw new ApiFailure(
        409,
        "MEDIA_POLICY_409",
        "The chapter policy has changed. Reload the editor before saving.",
      );
    const titleKey = d.title.toLowerCase();
    if (titleKey) {
      const claim = await tx.chapterTitleClaim.findUnique({
        where: { workId_titleKey: { workId: w.id, titleKey } },
      });
      if (claim && claim.chapterId !== id)
        throw new ApiFailure(
          409,
          "TITLE_409",
          "A chapter with this title already exists in this story.",
        );
      await tx.chapterTitleClaim.upsert({
        where: { workId_titleKey: { workId: w.id, titleKey } },
        create: { workId: w.id, titleKey, chapterId: id },
        update: {},
      });
    }
    await tx.chapterRevision.create({
      data: {
        id: revisionId,
        chapterId: id,
        sequence,
        title: d.title,
        titleKey,
        content: d.content as Prisma.InputJsonValue,
        sourceMode: d.sourceMode,
        policyVersion: d.policyVersion,
        createdAt: this.commands.clock.now(),
      },
    });
    if (d.content.kind === "pages")
      await this.media.attachDraft(tx, {
        revisionId,
        workId: w.id,
        ownerId: w.ownerId,
        slots: d.content.pages,
        requireReady: false,
        policyVersion: d.policyVersion,
      });
  }
  refreshClaims(tx: DbTx, id: string) {
    return refreshChapterTitleClaims(tx, id);
  }
  async map(tx: DbTx, id: string): Promise<ChapterDraft> {
    const c = await tx.chapter.findUniqueOrThrow({ where: { id } }),
      w = await tx.work.findUniqueOrThrow({ where: { id: c.workId } }),
      d = await tx.chapterRevision.findUniqueOrThrow({
        where: { id: c.draftRevisionId },
      }),
      p = c.publishedRevisionId
        ? await tx.chapterRevision.findUniqueOrThrow({
            where: { id: c.publishedRevisionId },
          })
        : null,
      s = c.scheduledRevisionId
        ? await tx.chapterSchedule.findFirst({
            where: {
              chapterId: id,
              state: { in: ["queued", "blocked", "retry"] },
            },
          })
        : null;
    const draft = {
      title: d.title,
      content: d.content as DraftInput["content"],
      sourceMode: d.sourceMode as DraftInput["sourceMode"],
      policyVersion: d.policyVersion,
    };
    const warnings: string[] = [];
    let pageAssets: ChapterDraft["pageAssets"] = [];
    if (draft.content.kind === "pages") {
      if (!draft.content.pages.length)
        warnings.push("This chapter has no pages yet.");
      const assets = await tx.mediaAsset.findMany({
        where: {
          id: {
            in: draft.content.pages.flatMap((p) =>
              p.assetId ? [p.assetId] : [],
            ),
          },
        },
      });
      pageAssets = assets.map((a) => ({
        assetId: a.id,
        state: a.state as ChapterDraft["pageAssets"][number]["state"],
        declaredSize: a.declaredSize,
        sizeBytes: a.sizeBytes,
        width: a.width,
        height: a.height,
        mime: a.mime as ChapterDraft["pageAssets"][number]["mime"],
        errorCode: a.errorCode,
      }));
      if (
        draft.content.pages.some(
          (p) =>
            !p.assetId ||
            !assets.some((a) => a.id === p.assetId && a.state === "ready"),
        )
      )
        warnings.push(
          "Some pages are not ready. Upload them again before publication.",
        );
    }
    return {
      id: c.id,
      workId: c.workId,
      number: Number(c.number),
      version: c.version,
      workVersion: w.version,
      title: d.title,
      state: chapterState(
        draft,
        p
          ? { title: p.title, content: p.content as DraftInput["content"] }
          : null,
        !!c.scheduledRevisionId,
      ),
      updatedAt: c.updatedAt.toISOString(),
      publishedAt: c.publishedAt?.toISOString() ?? null,
      scheduledAt: s?.publishAt.toISOString() ?? null,
      draftRevisionId: c.draftRevisionId,
      publishedRevisionId: c.publishedRevisionId,
      scheduledRevisionId: c.scheduledRevisionId,
      draft,
      pageAssets,
      publicationIssue:
        s && ["blocked", "retry"].includes(s.state)
          ? {
              state: s.state as "blocked" | "retry",
              message: s.lastError ?? "Publication could not be completed yet.",
              nextAttemptAt: s.nextAttemptAt.toISOString(),
            }
          : null,
      warnings,
    };
  }
  async getOwned(p: Principal, workId: string, id: string) {
    await this.reads.assertAllowed(p);
    return this.repo.db.transaction(async (tx) => {
      await this.works.lockOwned(tx, p.userId, workId);
      await this.repo.lock(tx, workId, id);
      return this.map(tx, id);
    });
  }
  async listOwned(p: Principal, workId: string, raw: unknown) {
    const q = parse(querySchema, raw);
    await this.reads.assertAllowed(p);
    return this.repo.db.transaction(async (tx) => {
      await this.works.lockOwned(tx, p.userId, workId);
      const state = Prisma.sql`CASE WHEN c.scheduled_revision_id IS NOT NULL THEN 'scheduled' WHEN p.id IS NOT NULL AND d.title=p.title AND d.content->>'kind'=p.content->>'kind' AND (CASE WHEN d.content->>'kind'='text' THEN d.content->'body'=p.content->'body' ELSE jsonb_path_query_array(d.content,'$.pages[*].assetId')=jsonb_path_query_array(p.content,'$.pages[*].assetId') END) THEN 'published' ELSE 'draft' END`;
      const where = Prisma.sql`c.work_id=${workId}::uuid AND d.title ILIKE ${"%" + q.q.replace(/[\\%_]/g, "\\$&") + "%"} ${q.state ? Prisma.sql`AND (${state})=${q.state}` : Prisma.empty}`;
      const from = Prisma.sql`FROM chapters c JOIN chapter_revisions d ON d.id=c.draft_revision_id LEFT JOIN chapter_revisions p ON p.id=c.published_revision_id WHERE ${where}`;
      const rows = await tx.$queryRaw<{ id: string }[]>(
          Prisma.sql`SELECT c.id ${from} ORDER BY c.number ${q.direction === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`} LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
        ),
        count = await tx.$queryRaw<{ n: bigint }[]>(
          Prisma.sql`SELECT count(*) AS n ${from}`,
        );
      const items = await Promise.all(
        rows.map(async (r) => {
          const {
            draft,
            warnings,
            workVersion,
            draftRevisionId,
            publishedRevisionId,
            scheduledRevisionId,
            ...summary
          } = await this.map(tx, r.id);
          return summary;
        }),
      );
      return {
        items,
        page: q.page,
        limit: q.limit,
        total: Number(count[0].n),
        hasNext: q.page * q.limit < Number(count[0].n),
      };
    });
  }
}
