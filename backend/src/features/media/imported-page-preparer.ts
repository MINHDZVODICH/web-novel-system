import { Inject, Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { DatabaseService } from "../../core/database/database.service";
import {
  MEDIA_STORAGE,
  type MediaStorage,
} from "../../core/storage/media-storage";
import type { ChapterMediaPolicy } from "../../shared/contracts/chapters";
import { verifyPage } from "../../core/media/verify-image";
import { MediaResultConsumer } from "./media-result-consumer";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
@Injectable()
export class ImportedPagePreparer {
  constructor(
    @Inject(DatabaseService) readonly db: DatabaseService,
    @Inject(MEDIA_STORAGE) readonly storage: MediaStorage,
    @Inject(MediaResultConsumer) readonly consumer: MediaResultConsumer,
    @Inject(CLOCK) readonly clock: Clock,
  ) {}
  async prepareImportedPage(i: {
    ownerId: string;
    workId: string;
    importId: string;
    index: number;
    bytes: Uint8Array;
    policy: ChapterMediaPolicy;
  }): Promise<{ assetId: string; sizeBytes: number }> {
    if (
      !Number.isInteger(i.index) ||
      i.index < 1 ||
      i.index > i.policy.maxPages
    )
      throw new Error("Invalid import page index");
    const verified = await verifyPage(i.bytes, i.policy);
    const hex = createHash("sha256")
        .update(i.importId + ":" + i.index)
        .digest("hex"),
      id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
    const sourceKey = `staging/${i.ownerId}/${id}/page-${i.policy.version}-${i.policy.maxImageBytes}-${i.policy.maxPixels}/upload`;
    const a = await this.db.transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id=${i.ownerId}::uuid FOR UPDATE`;
      const work = await tx.$queryRaw<
        { owner_id: string; locked: boolean }[]
      >`SELECT owner_id,locked FROM works WHERE id=${i.workId}::uuid AND deleted_at IS NULL FOR UPDATE`;
      if (!work[0] || work[0].owner_id !== i.ownerId || work[0].locked)
        throw new Error("Import story unavailable");
      const job = await tx.chapterImport.findUnique({
        where: { id: i.importId },
      });
      if (
        !job ||
        job.ownerId !== i.ownerId ||
        job.workId !== i.workId ||
        job.policyVersion !== i.policy.version ||
        job.expiresAt <= this.clock.now() ||
        !["processing", "ready"].includes(job.state)
      )
        throw new Error("Import is not active");
      const a = await tx.mediaAsset.upsert({
        where: { id },
        create: {
          id,
          ownerId: i.ownerId,
          workId: i.workId,
          policyVersion: i.policy.version,
          purpose: "chapter_page",
          sourceKey,
          declaredMime: verified.mime,
          declaredSize: i.bytes.length,
          createdAt: this.clock.now(),
        },
        update: {},
      });
      if (
        a.sourceKey !== sourceKey ||
        a.ownerId !== i.ownerId ||
        a.workId !== i.workId ||
        a.declaredSize !== i.bytes.length ||
        ["deleted", "pending_delete", "rejected"].includes(a.state)
      )
        throw new Error("Import page is no longer available");
      await tx.$queryRaw`SELECT id FROM media_assets WHERE id=${id}::uuid FOR UPDATE`;
      await tx.importAssetReference.upsert({
        where: { importId_assetId: { importId: i.importId, assetId: id } },
        create: { importId: i.importId, assetId: id },
        update: {},
      });
      return a;
    });
    if (a.state === "ready")
      return { assetId: id, sizeBytes: a.sizeBytes ?? verified.bytes.length };
    const sourceVersionId = await this.storage.writeStaging(
        sourceKey,
        i.bytes,
        verified.mime,
      ),
      key =
        "verified/" +
        id +
        "/" +
        createHash("sha256").update(sourceVersionId).digest("hex") +
        (verified.mime === "image/png"
          ? ".png"
          : verified.mime === "image/webp"
            ? ".webp"
            : ".jpg");
    await this.storage.writeVerified(key, verified.bytes, verified.mime);
    await this.consumer.applyMediaResult({
      eventId: createHash("sha256")
        .update(sourceKey + "@" + sourceVersionId)
        .digest("hex"),
      assetId: id,
      sourceKey,
      sourceVersionId,
      outcome: "ready",
      verifiedKey: key,
      checksum: verified.checksum,
      width: verified.width,
      height: verified.height,
      mime: verified.mime,
      sizeBytes: verified.bytes.length,
    });
    return { assetId: id, sizeBytes: a.sizeBytes ?? verified.bytes.length };
  }
}
