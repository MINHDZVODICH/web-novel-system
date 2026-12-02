import { lockReaderUsers } from "../../shared/policies/reader-user-locks";
import { Inject, Injectable } from "@nestjs/common";
import { DatabaseService } from "../../core/database/database.service";
import {
  ADMIN_WORK_ACCESS,
  type AdminWorkAccess,
} from "../../shared/contracts/author-access";
import type { Principal } from "../../shared/contracts/auth";
import {
  PUBLISHED_READING_ACCESS,
  type PublishedReadingAccess,
} from "../../shared/contracts/published-reading";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { ReadingEventService } from "./reading-event.service";
import type { ReadingEventRow } from "./reading-event.repository";
const conflict = (message: string) =>
  new ApiFailure(409, "REVIEW_409", message);
const dto = (r: ReadingEventRow) => ({
  id: r.id,
  kind: r.kind,
  workId: r.work_id,
  chapterId: r.chapter_id,
  actor: r.user_id ? { kind: "member", userId: r.user_id } : { kind: "guest" },
  eventAt: r.event_at.toISOString(),
  state: r.state,
  reasonCode: r.reason_code,
  version: r.version,
});
@Injectable()
export class ReadingReviewService {
  constructor(
    @Inject(DatabaseService) private db: DatabaseService,
    @Inject(ADMIN_WORK_ACCESS) private admin: AdminWorkAccess,
    @Inject(PUBLISHED_READING_ACCESS) private chapters: PublishedReadingAccess,
    @Inject(ReadingEventService) private events: ReadingEventService,
    @Inject(CLOCK) private clock: Clock,
  ) {}
  async list(p: Principal, q: { page: number; limit: number; state: string }) {
    return this.db.transaction(async (tx) => {
      await this.admin.assertAllowed(tx, p);
      const rows = await tx.$queryRaw<
        ReadingEventRow[]
      >`SELECT * FROM reading_events WHERE state=${q.state} ORDER BY event_at,id LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`;
      const [n] = await tx.$queryRaw<
        { n: bigint }[]
      >`SELECT count(*) AS n FROM reading_events WHERE state=${q.state}`;
      return { items: rows.map(dto), total: Number(n.n) };
    });
  }
  async decide(
    p: Principal,
    id: string,
    input: {
      decision: "accept" | "reject";
      reason: string;
      expectedVersion: number;
    },
  ) {
    await this.db.transaction((tx) => this.admin.assertAllowed(tx, p));
    return this.db.transaction(async (tx) => {
      const [first] = await tx.$queryRaw<
        ReadingEventRow[]
      >`SELECT * FROM reading_events WHERE id=${id}::uuid`;
      if (!first) {
        await this.admin.assertAllowed(tx, p);
        throw new ApiFailure(404, "EVENT_404", "Reading event not found.");
      }
      const users = [
        ...new Set(
          [p.userId, first.owner_id, first.user_id].filter(
            (id): id is string => !!id,
          ),
        ),
      ].sort();
      // Serialize overlapping reviews before any exclusive actor-user lock.
      for (const user of users)
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"reading-review-user:" + user},0))`;
      await lockReaderUsers(
        tx,
        users.filter((id) => id !== p.userId),
      );
      await this.admin.assertAllowed(tx, p);
      const publicChapter = await this.chapters.lockPublished(
        tx,
        first.work_id,
        first.chapter_id,
      );
      const [r] = await tx.$queryRaw<
        ReadingEventRow[]
      >`SELECT * FROM reading_events WHERE id=${id}::uuid FOR UPDATE`;
      if (!r)
        throw new ApiFailure(404, "EVENT_404", "Reading event not found.");
      const target = input.decision === "accept" ? "eligible" : "rejected";
      if (r.state !== "quarantined") {
        if (r.state === target) return dto(r);
        throw conflict("This event already has a final decision.");
      }
      if (r.version !== input.expectedVersion)
        throw conflict("The event has changed. Reload and try again.");
      if (target === "eligible") {
        if (!publicChapter)
          throw conflict("The story or chapter is no longer public.");
        if (r.user_id) {
          const user = await tx.user.findUnique({ where: { id: r.user_id } });
          if (!user || user.status !== "active")
            throw conflict("The reading account is no longer active.");
        }
        if (r.kind === "complete") {
          const [base] = await tx.$queryRaw<
            { state: string }[]
          >`SELECT state FROM reading_events WHERE id=${r.base_view_event_id}::uuid FOR SHARE`;
          if (base?.state !== "eligible")
            throw conflict(
              "Accept the associated view before this completion.",
            );
        }
        await this.events.credit(tx, r);
      }
      const [updated] = await tx.$queryRaw<
        ReadingEventRow[]
      >`UPDATE reading_events SET state=${target},reason_code=${target === "eligible" ? "ADMIN_ACCEPTED" : "ADMIN_REJECTED"},version=version+1,reviewed_at=${this.clock.now()} WHERE id=${id}::uuid RETURNING *`;
      await tx.auditLog.create({
        data: {
          actorId: p.userId,
          action: `reading.${input.decision}`,
          resourceType: "reading_event",
          resourceId: id,
          metadata: { reason: input.reason },
        },
      });
      return dto(updated);
    });
  }
}
