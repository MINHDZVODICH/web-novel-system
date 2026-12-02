import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { DbTx } from "../../core/database/database.service";
import type {
  ChapterMediaAccess as Port,
  PageSlotInput,
  VerifiedPage,
} from "../../shared/contracts/chapters";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
async function lockAssets(tx: DbTx, ids: string[]) {
  if (!ids.length) return new Map();
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM media_assets WHERE id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`,
  );
  const rows = await tx.mediaAsset.findMany({ where: { id: { in: ids } } });
  return new Map(rows.map((a) => [a.id, a]));
}
@Injectable()
export class ChapterMediaAccess implements Port {
  async attachDraft(
    tx: DbTx,
    i: {
      revisionId: string;
      workId: string;
      ownerId: string;
      slots: PageSlotInput[];
      requireReady: boolean;
      policyVersion: number;
    },
  ) {
    const ids = [
        ...new Set(i.slots.flatMap((s) => (s.assetId ? [s.assetId] : []))),
      ].sort(),
      assets = await lockAssets(tx, ids);
    if (i.requireReady && i.slots.some((s) => !s.assetId))
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "All chapter pages must be ready before publication.",
      );
    for (const id of ids) {
      const a = assets.get(id);
      if (
        !a ||
        a.ownerId !== i.ownerId ||
        a.workId !== i.workId ||
        a.purpose !== "chapter_page" ||
        ["deleted", "pending_delete"].includes(a.state)
      )
        throw new ApiFailure(404, "MEDIA_404", "Chapter page not found.");
      if (i.requireReady && a.state !== "ready")
        throw new ApiFailure(
          400,
          "VALIDATION_400",
          "All chapter pages must be ready before publication.",
        );
    }
    if (ids.length)
      await tx.chapterAssetReference.createMany({
        data: ids.map((assetId) => ({ revisionId: i.revisionId, assetId })),
      });
    if (i.slots.length)
      await tx.chapterPageSlot.createMany({
        data: i.slots.map((s, index) => ({
          ...s,
          revisionId: i.revisionId,
          ordinal: index + 1,
        })),
      });
  }
  async validateReady(
    tx: DbTx,
    i: {
      revisionId: string;
      workId: string;
      ownerId: string;
      policyVersion: number;
    },
  ): Promise<VerifiedPage[]> {
    const slots = await tx.chapterPageSlot.findMany({
        where: { revisionId: i.revisionId },
        orderBy: { ordinal: "asc" },
      }),
      policy = await tx.chapterMediaPolicy.findUniqueOrThrow({
        where: { version: i.policyVersion },
      }),
      rules = policy.rules as {
        maxPages: number;
        maxImageBytes: number;
        maxChapterBytes: number;
        maxPixels: number;
        mimeTypes: string[];
      };
    if (!slots.length || slots.length > rules.maxPages)
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "Choose between 1 and the allowed number of pages.",
      );
    const ids = [
        ...new Set(slots.flatMap((s) => (s.assetId ? [s.assetId] : []))),
      ].sort(),
      assets = await lockAssets(tx, ids),
      refs = await tx.chapterAssetReference.count({
        where: { revisionId: i.revisionId, assetId: { in: ids } },
      });
    if (refs !== ids.length)
      throw new ApiFailure(
        409,
        "MEDIA_409",
        "Some chapter page references are unavailable. Save the chapter again.",
      );
    const result: VerifiedPage[] = [];
    let inputBytes = 0,
      outputBytes = 0;
    for (const slot of slots) {
      const a = slot.assetId ? assets.get(slot.assetId) : null;
      if (
        !a ||
        a.ownerId !== i.ownerId ||
        a.workId !== i.workId ||
        a.purpose !== "chapter_page" ||
        a.state !== "ready" ||
        !a.sourceVersionId ||
        !a.verifiedObjectKey ||
        !a.mime ||
        !a.width ||
        !a.height ||
        !a.sizeBytes ||
        !rules.mimeTypes.includes(a.mime) ||
        a.declaredSize > rules.maxImageBytes ||
        a.sizeBytes > rules.maxImageBytes ||
        a.width * a.height > rules.maxPixels
      )
        throw new ApiFailure(
          400,
          "VALIDATION_400",
          "All chapter pages must be verified and within the media limits.",
        );
      inputBytes += a.declaredSize;
      outputBytes += a.sizeBytes;
      result.push({
        assetId: a.id,
        sourceVersionId: a.sourceVersionId,
        verifiedObjectKey: a.verifiedObjectKey,
        mime: a.mime,
        sizeBytes: a.sizeBytes,
        width: a.width,
        height: a.height,
      });
    }
    if (
      inputBytes > rules.maxChapterBytes ||
      outputBytes > rules.maxChapterBytes
    )
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "This chapter exceeds the image size limit.",
      );
    return result;
  }
}
