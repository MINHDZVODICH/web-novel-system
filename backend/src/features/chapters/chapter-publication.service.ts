import { Inject, Injectable, Optional } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { CatalogCacheService } from "../catalog/catalog-cache.service";
import {
  ChapterCommandService,
  versionConflict,
} from "./chapter-command.service";
import { ChapterDraftService } from "./chapter-draft.service";
import {
  publicationSchema,
  bulkNowSchema,
  parse,
  normalizeDraft,
} from "./chapters.dto";
import { publishRevision } from "./publication-mutation";
import type { Principal } from "../../shared/contracts/auth";
import type { ChapterDraft } from "../../shared/contracts/chapters";
@Injectable()
export class ChapterPublicationService {
  constructor(
    @Inject(ChapterCommandService) readonly commands: ChapterCommandService,
    @Inject(ChapterDraftService) readonly drafts: ChapterDraftService,
    @Optional()
    @Inject(CatalogCacheService)
    private readonly cache?: CatalogCacheService,
  ) {}
  async publish(
    p: Principal,
    workId: string,
    id: string,
    body: unknown,
    key: string,
  ) {
    const raw = parse(publicationSchema, body),
      input = {
        ...raw,
        ...(raw.draft ? { draft: normalizeDraft(raw.draft) } : {}),
      };
    const result = await this.commands.run(
      p,
      workId,
      "publish:" + id,
      key,
      () => input,
      async (tx, w) => {
        const c = await this.drafts.repo.lock(tx, workId, id);
        if (c.version !== input.expectedVersion) throw versionConflict();
        if (input.draft)
          await this.drafts.saveInTx(tx, w, id, {
            ...input.draft,
            expectedVersion: input.expectedVersion,
          });
        await publishRevision(tx, w, id, {
          media: this.drafts.media,
          works: this.drafts.works,
          clock: this.commands.clock,
          actorId: p.userId,
        });
        return this.drafts.map(tx, id);
      },
    );
    await this.cache?.bumpCatalogVersion();
    return result;
  }
  async publishSelected(
    p: Principal,
    workId: string,
    body: unknown,
    key: string,
  ): Promise<ChapterDraft[]> {
    const input = parse(bulkNowSchema, body);
    const result = await this.commands.run<ChapterDraft[]>(
      p,
      workId,
      "publish:selection",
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
        }
        const rows = await tx.$queryRaw<{ asset_id: string }[]>(
          Prisma.sql`SELECT DISTINCT r.asset_id FROM chapter_asset_references r JOIN chapters c ON c.draft_revision_id=r.revision_id WHERE c.id IN (${Prisma.join(sorted.map((x) => Prisma.sql`${x.chapterId}::uuid`))}) ORDER BY r.asset_id`,
        );
        if (rows.length)
          await tx.$queryRaw(
            Prisma.sql`SELECT id FROM media_assets WHERE id IN (${Prisma.join(rows.map((x) => Prisma.sql`${x.asset_id}::uuid`))}) ORDER BY id FOR UPDATE`,
          );
        for (const item of sorted)
          await publishRevision(tx, w, item.chapterId, {
            media: this.drafts.media,
            works: this.drafts.works,
            clock: this.commands.clock,
            actorId: p.userId,
          });
        return Promise.all(
          input.items.map((x) => this.drafts.map(tx, x.chapterId)),
        );
      },
    );
    await this.cache?.bumpCatalogVersion();
    return result;
  }
}
