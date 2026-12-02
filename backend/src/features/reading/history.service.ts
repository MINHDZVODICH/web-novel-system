import { lockReaderUsers } from "../../shared/policies/reader-user-locks";
import { Inject, Injectable } from "@nestjs/common";
import { DatabaseService } from "../../core/database/database.service";
import {
  IDENTITY_READER,
  type IdentityReader,
  type Principal,
} from "../../shared/contracts/auth";
import {
  PUBLIC_READER_ACCESS,
  type PublicReaderAccess,
} from "../../shared/contracts/reader-access";
import {
  PUBLISHED_READING_ACCESS,
  type PublishedReadingAccess,
} from "../../shared/contracts/published-reading";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { HistoryRepository } from "./history.repository";
import { tokenHash } from "./reading-identity.service";
const missing = () =>
  new ApiFailure(404, "WORK_404", "Story or chapter not found.");
@Injectable()
export class HistoryService {
  constructor(
    @Inject(DatabaseService) private db: DatabaseService,
    @Inject(IDENTITY_READER) private identity: IdentityReader,
    @Inject(PUBLIC_READER_ACCESS) private works: PublicReaderAccess,
    @Inject(PUBLISHED_READING_ACCESS) private chapters: PublishedReadingAccess,
    @Inject(HistoryRepository) private repo: HistoryRepository,
    @Inject(CLOCK) private clock: Clock,
  ) {}
  async save(
    p: Principal,
    work: string,
    input: { chapterId: string; percent: number; eventId: string },
  ) {
    const hash = tokenHash(
      JSON.stringify([work, input.chapterId, input.percent]),
    );
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      if (!(await this.chapters.lockPublished(tx, work, input.chapterId)))
        throw missing();
      await this.identity.assertSession(tx, p);
      await this.repo.lock(tx, p.userId);
      const old = await this.repo.receipt(tx, p.userId, input.eventId);
      if (old) {
        if (old.payload_hash !== hash)
          throw new ApiFailure(
            409,
            "EVENT_409",
            "This history event cannot be reused.",
          );
        return old.outcome;
      }
      await this.repo.save(
        tx,
        p.userId,
        work,
        input.chapterId,
        input.percent,
        this.clock.now(),
      );
      const result = await this.repo.entry(tx, p.userId, work);
      await this.repo.remember(
        tx,
        p.userId,
        work,
        input.eventId,
        hash,
        result,
        this.clock.now(),
      );
      return result;
    });
  }
  async get(p: Principal, work: string) {
    return this.db.transaction(async (tx) => {
      await this.identity.assertSession(tx, p);
      if (!(await this.works.lockPublic(tx, work))) throw missing();
      return this.repo.entry(tx, p.userId, work);
    });
  }
  async list(p: Principal, q: Parameters<HistoryRepository["list"]>[2]) {
    return this.db.client.$transaction(
      async (tx) => {
        await this.identity.assertSession(tx, p);
        return this.repo.list(tx, p.userId, q);
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
}
