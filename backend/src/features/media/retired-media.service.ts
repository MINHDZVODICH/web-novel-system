import { Inject, Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { DbTx } from "../../core/database/database.service";
import { coverLimits, type ImageLimits } from "../../core/media/verify-image";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import type { WorkDeletionMedia } from "../../shared/contracts/work-deletion";
import { MediaPolicyReader } from "./media-policy.service";
@Injectable()
export class RetiredMediaService implements WorkDeletionMedia {
  constructor(
    @Inject(CLOCK) readonly clock: Clock,
    @Inject(MediaPolicyReader) readonly policies: MediaPolicyReader,
  ) {}
  async enqueue(
    tx: DbTx,
    kind: "media" | "archive",
    key: string,
    versionId: string | null,
    scan = false,
    next = this.clock.now(),
    reopen = false,
  ) {
    const identity = createHash("sha256")
      .update(JSON.stringify([kind, key, versionId, scan]))
      .digest("hex");
    return tx.workObjectCleanupJob.upsert({
      where: { identity },
      create: {
        identity,
        kind,
        key,
        versionId,
        scan,
        nextAttemptAt: next,
        createdAt: this.clock.now(),
      },
      update: reopen
        ? {
            state: "queued",
            holder: null,
            leaseUntil: null,
            fence: { increment: 1 },
            nextAttemptAt: next,
          }
        : {},
    });
  }
  async retire(tx: DbTx, ids: string[]) {
    const works = await tx.work.findMany({
        where: { id: { in: ids } },
        select: { coverId: true },
      }),
      refs = await tx.mediaReference.findMany({
        where: { workId: { in: ids } },
        select: { assetId: true },
      });
    const assets = await tx.mediaAsset.findMany({
      where: {
        OR: [
          { workId: { in: ids } },
          {
            id: {
              in: [
                ...works.map((w) => w.coverId),
                ...refs.map((r) => r.assetId),
              ],
            },
          },
        ],
      },
      orderBy: { id: "asc" },
    });
    const result = { pageIds: [] as string[], coverIds: [] as string[] };
    for (const candidate of assets) {
      await tx.$queryRaw`SELECT id FROM media_assets WHERE id=${candidate.id}::uuid FOR UPDATE`;
      const a = await tx.mediaAsset.findUniqueOrThrow({
        where: { id: candidate.id },
      });
      const outside =
        (await tx.work.count({
          where: { id: { notIn: ids }, coverId: a.id },
        })) +
        (await tx.mediaReference.count({
          where: { assetId: a.id, workId: { notIn: ids } },
        }));
      const other = await tx.$queryRaw<
        { n: bigint }[]
      >`SELECT count(*) AS n FROM chapter_asset_references r JOIN chapter_revisions v ON v.id=r.revision_id JOIN chapters c ON c.id=v.chapter_id WHERE r.asset_id=${a.id}::uuid AND c.work_id NOT IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})`;
      const otherImports = await tx.$queryRaw<
        { n: bigint }[]
      >`SELECT count(*) AS n FROM import_asset_references r JOIN chapter_imports i ON i.id=r.import_id WHERE r.asset_id=${a.id}::uuid AND i.work_id NOT IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})`;
      if (outside || Number(other[0].n) || Number(otherImports[0].n)) continue;
      await tx.retiredMedia.upsert({
        where: { assetId: a.id },
        create: {
          assetId: a.id,
          ownerId: a.ownerId,
          sourceKey: a.sourceKey,
          purpose: a.purpose,
          policyVersion: a.policyVersion,
          declaredSize: a.declaredSize,
          declaredMime: a.declaredMime,
          retiredAt: this.clock.now(),
        },
        update: {},
      });
      if (a.sourceVersionId)
        await this.enqueue(tx, "media", a.sourceKey, a.sourceVersionId);
      if (a.verifiedObjectKey)
        await this.enqueue(tx, "media", a.verifiedObjectKey, null);
      for (const v of await tx.mediaDiscardedVersion.findMany({
        where: { assetId: a.id },
      })) {
        await this.enqueue(tx, "media", v.sourceKey, v.sourceVersionId);
        if (v.verifiedObjectKey)
          await this.enqueue(tx, "media", v.verifiedObjectKey, null);
      }
      await this.enqueue(
        tx,
        "media",
        a.sourceKey,
        null,
        true,
        new Date(this.clock.now().getTime() + 300000),
      );
      await tx.mediaAsset.update({
        where: { id: a.id },
        data: { state: "pending_delete" },
      });
      (a.purpose === "chapter_page" ? result.pageIds : result.coverIds).push(
        a.id,
      );
    }
    for (const i of await tx.chapterImport.findMany({
      where: { workId: { in: ids } },
    })) {
      if (i.sourceVersionId)
        await this.enqueue(tx, "archive", i.sourceKey, i.sourceVersionId);
      await this.enqueue(
        tx,
        "archive",
        i.sourceKey,
        null,
        true,
        new Date(this.clock.now().getTime() + 300000),
      );
    }
    return result;
  }
  async purge(tx: DbTx, ids: string[]) {
    if (!ids.length) return;
    await tx.mediaReceipt.deleteMany({ where: { assetId: { in: ids } } });
    await tx.mediaDiscardedVersion.deleteMany({
      where: { assetId: { in: ids } },
    });
    await tx.mediaAsset.deleteMany({ where: { id: { in: ids } } });
  }
  async acceptResult(tx: DbTx, r: any, payloadHash: string) {
    const a = await tx.retiredMedia.findUnique({
      where: { assetId: r.assetId },
    });
    if (
      !a ||
      a.sourceKey !== r.sourceKey ||
      !a.sourceKey.startsWith(`staging/${a.ownerId}/${a.assetId}/`)
    )
      throw new Error("Media result correlation failed");
    if (r.outcome === "ready") {
      const policy: ImageLimits =
        a.purpose === "chapter_page"
          ? await this.policies.byVersion(a.policyVersion!, tx)
          : coverLimits;
      const expected =
        "verified/" +
        a.assetId +
        "/" +
        createHash("sha256").update(r.sourceVersionId).digest("hex") +
        (r.mime === "image/png"
          ? ".png"
          : r.mime === "image/webp"
            ? ".webp"
            : ".jpg");
      if (
        r.verifiedKey !== expected ||
        (policy.maxPixels !== undefined && r.width * r.height > policy.maxPixels) ||
        r.sizeBytes > policy.maxImageBytes ||
        a.declaredSize > policy.maxImageBytes ||
        !policy.mimeTypes.includes(r.mime)
      )
        throw new Error("Retired result violates media policy");
    }
    const prior = await tx.mediaReceipt.findUnique({
      where: { eventId: r.eventId },
    });
    if (prior && prior.payloadHash !== payloadHash)
      throw new Error("Conflicting verification receipt");
    await this.enqueue(
      tx,
      "media",
      r.sourceKey,
      r.sourceVersionId,
      false,
      this.clock.now(),
      true,
    );
    if (r.outcome === "ready")
      await this.enqueue(
        tx,
        "media",
        r.verifiedKey,
        null,
        false,
        this.clock.now(),
        true,
      );
    if (!prior)
      await tx.mediaReceipt.create({
        data: {
          eventId: r.eventId,
          assetId: r.assetId,
          payloadHash,
          createdAt: this.clock.now(),
        },
      });
  }
}
