import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { DatabaseService } from "../../core/database/database.service";
import {
  IDENTITY_READER,
  type IdentityReader,
  type Principal,
} from "../../shared/contracts/auth";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { publicEligibility } from "../../shared/policies/public-work";
import { lockReaderUsers } from "../../shared/policies/reader-user-locks";
import { isUUID } from "../../shared/validation/uuid";

const restoreSchema = z.union([
  z
    .object({
      workIds: z
        .array(z.string().uuid().transform((v) => v.toLowerCase()))
        .min(1)
        .max(500),
    })
    .strict(),
  z
    .object({
      chapterIds: z
        .array(z.string().uuid().transform((v) => v.toLowerCase()))
        .min(1)
        .max(500),
    })
    .strict(),
]);

@Injectable()
export class MeHistoryService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(IDENTITY_READER) private readonly identity: IdentityReader,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async removeChapter(p: Principal, rawWorkId: string, rawChapterId: string) {
    if (!isUUID(rawWorkId) || !isUUID(rawChapterId)) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid identifier.");
    }
    const workId = rawWorkId.toLowerCase();
    const chapterId = rawChapterId.toLowerCase();
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      const count = await tx.$executeRaw`
        UPDATE reading_history
        SET deleted_at = ${this.clock.now()}, batch_id = NULL
        WHERE user_id = ${p.userId}::uuid
          AND work_id = ${workId}::uuid
          AND chapter_id = ${chapterId}::uuid
          AND deleted_at IS NULL
      `;
      if (count === 0) {
        throw new ApiFailure(
          404,
          "HISTORY_404",
          "Reading history entry not found.",
        );
      }
      return null;
    });
  }

  async clearAll(p: Principal) {
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      const batchId = randomUUID();
      const deletedCount = await tx.$executeRaw`
        UPDATE reading_history
        SET deleted_at = ${this.clock.now()}, batch_id = ${batchId}::uuid
        WHERE user_id = ${p.userId}::uuid AND deleted_at IS NULL
      `;
      return { deletedCount };
    });
  }

  async restore(p: Principal, body: unknown) {
    const parsed = restoreSchema.safeParse(body);
    if (!parsed.success) {
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "Provide either workIds or chapterIds (1..500 UUIDs).",
      );
    }
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      const ids =
        "workIds" in parsed.data
          ? parsed.data.workIds
          : parsed.data.chapterIds;
      const filterCol =
        "workIds" in parsed.data
          ? Prisma.sql`h.work_id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})`
          : Prisma.sql`h.chapter_id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})`;
      const restoredCount = await tx.$executeRaw(
        Prisma.sql`UPDATE reading_history h
          SET deleted_at = NULL, batch_id = NULL
          FROM works w, chapters c
          WHERE h.user_id = ${p.userId}::uuid
            AND h.deleted_at IS NOT NULL
            AND ${filterCol}
            AND w.id = h.work_id
            AND ${publicEligibility("w")}
            AND c.id = h.chapter_id
            AND c.work_id = w.id
            AND c.published_at IS NOT NULL
            AND c.published_revision_id IS NOT NULL`,
      );
      return { restoredCount };
    });
  }
}
