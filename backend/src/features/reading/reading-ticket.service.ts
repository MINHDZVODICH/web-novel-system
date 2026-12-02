import { ReadingRatePolicy } from "./reading-rate-policy";
import {
  IDENTITY_READER,
  type IdentityReader,
} from "../../shared/contracts/auth";
import { Inject, Injectable } from "@nestjs/common";
import { randomBytes, randomUUID } from "node:crypto";
import { DatabaseService } from "../../core/database/database.service";
import {
  PUBLISHED_READING_ACCESS,
  type PublishedReadingAccess,
} from "../../shared/contracts/published-reading";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { APP_CONFIG, type AppConfig } from "../../config/env";
import { READING_DEFAULTS } from "../../config/reading-policy";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { tokenHash } from "./reading-identity.service";
import type { ReadingActor } from "./reading.dto";
@Injectable()
export class ReadingTicketService {
  constructor(
    @Inject(ReadingRatePolicy) private readonly rate: ReadingRatePolicy,
    @Inject(IDENTITY_READER) private readonly identity: IdentityReader,
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(PUBLISHED_READING_ACCESS)
    private readonly published: PublishedReadingAccess,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}
  async issue(
    actor: ReadingActor,
    workId: string,
    chapterId: string,
    mode: "safe" | "all",
  ) {
    const result = await this.db.transaction(async (tx) => {
      if (actor.kind === "member")
        await this.identity.assertSession(tx, actor.principal);
      const c = await this.published.lockPublished(tx, workId, chapterId);
      if (!c) throw new ApiFailure(404, "CHAPTER_404", "Chapter not found.");
      const w = await tx.work.findUniqueOrThrow({ where: { id: workId } });
      if (mode === "safe" && w.effectiveContentRating !== "safe")
        throw new ApiFailure(404, "CHAPTER_404", "Chapter not found.");
      const policy = this.config.readingPolicy || READING_DEFAULTS,
        token = randomBytes(32).toString("base64url"),
        now = this.clock.now(),
        expires = new Date(now.getTime() + policy.ticketTtlSeconds * 1000);
      if (await this.rate.check(tx, actor, "ticket", now))
        return { limited: this.rate.limited(now) };
      await this.rate.registerChapter(tx, actor, chapterId, now);
      await tx.$executeRaw`INSERT INTO reading_tickets(id,token_hash,actor_key,work_id,chapter_id,revision_id,owner_id,issued_at,expires_at) VALUES(${randomUUID()}::uuid,${tokenHash(token)},${actor.key},${workId}::uuid,${chapterId}::uuid,${c.revisionId}::uuid,${c.ownerId}::uuid,${now},${expires})`;
      return {
        ticket: token,
        expiresAt: expires.toISOString(),
        minimumViewAgeMs: policy.minAgeMs,
      };
    });
    if ("limited" in result) throw result.limited;
    return result;
  }
}
