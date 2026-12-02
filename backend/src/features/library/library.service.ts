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
  PUBLIC_METRICS_WRITE,
  type PublicMetricsWrite,
} from "../../shared/contracts/public-metrics";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { LibraryRepository, type StateRow } from "./library.repository";
import type { LibraryCommand, LibraryState } from "./library.dto";
const missing = () => new ApiFailure(404, "WORK_404", "Story not found.");
@Injectable()
export class LibraryService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(IDENTITY_READER) private readonly identity: IdentityReader,
    @Inject(PUBLIC_READER_ACCESS) private readonly works: PublicReaderAccess,
    @Inject(PUBLIC_METRICS_WRITE) private readonly metrics: PublicMetricsWrite,
    @Inject(LibraryRepository) private readonly repo: LibraryRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}
  private dto(id: string, r: StateRow | null): LibraryState {
    return {
      workId: id,
      bookmarked: r?.bookmarked ?? false,
      status: r?.status ?? null,
      rating: r?.rating_tenths != null ? r.rating_tenths / 10 : null,
      version: r?.version ?? 0,
    };
  }
  async read(p: Principal, id: string) {
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      if (!(await this.works.lockPublic(tx, id))) throw missing();
      return this.dto(id, await this.repo.get(tx, p.userId, id));
    });
  }
  async change(p: Principal, id: string, c: LibraryCommand) {
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      const cleanup =
        c.kind === "unbookmark" || (c.kind === "rate" && c.rating === null);
      const publicWork = await this.works.lockPublic(tx, id);
      if (!publicWork && !cleanup) throw missing();
      await this.repo.lock(tx, p.userId, id);
      const old = await this.repo.get(tx, p.userId, id);
      if (!publicWork && !old) throw missing();
      const next = {
        bookmarked: old?.bookmarked ?? false,
        status: old?.status ?? null,
        rating_tenths: old?.rating_tenths ?? null,
        version: old?.version ?? 0,
      };
      if (c.kind === "unbookmark") {
        next.bookmarked = false;
        next.status = null;
        next.rating_tenths = null;
      } else if (c.kind === "bookmark") {
        if (!next.bookmarked) {
          next.bookmarked = true;
          next.status = "planning";
        }
        if (c.status) next.status = c.status;
      } else {
        next.rating_tenths =
          c.rating == null ? null : Math.round(c.rating * 10);
        if (c.rating !== null && !next.bookmarked) {
          next.bookmarked = true;
          next.status = "planning";
        }
      }
      if (
        next.bookmarked === (old?.bookmarked ?? false) &&
        next.status === (old?.status ?? null) &&
        next.rating_tenths === (old?.rating_tenths ?? null)
      )
        return this.dto(id, old);
      if (c.expectedVersion !== next.version)
        throw new ApiFailure(
          409,
          "VERSION_409",
          "Your library has changed. Reload and try again.",
        );
      next.version++;
      await this.repo.save(tx, p.userId, id, next, this.clock.now());
      if (next.bookmarked !== (old?.bookmarked ?? false))
        await this.metrics.bookmarkDelta(tx, id, next.bookmarked ? 1 : -1);
      if (next.rating_tenths !== (old?.rating_tenths ?? null))
        await this.metrics.markRatingDirty(tx, id, this.clock.now());
      return this.dto(id, { ...next, updated_at: this.clock.now() });
    });
  }
}
